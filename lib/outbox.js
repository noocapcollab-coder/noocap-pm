// PM OUTBOX: every email to a brand is a draft first. Harsh approves in the PM app, then n8n sends it from noocapcollab.
import { notion, plain, clearCache, pageIdOf } from './notion.js';
import { DS, todayIST, istStamp } from './tools.js';
import { schemaOf } from './actions.js';
import { setIf, discord, uploadToNotion, latestPart } from './briefs.js';
import { buildScriptPdf } from './pdf.js';
import { claude, costOf, PRICES } from './claude.js';
import { playbook } from './playbook.js';
import { buildMime, threadSubject, isBounceSubject } from './mime.js';
import { CREATOR_DOMAINS, isOurPerson } from './creatordomains.js';
import { FORMER_STAFF } from './formerstaff.js';

export const OUTBOX_DS = '12116e41-602e-431f-9907-3154545889ab';
// Drafts are short, plain follow-ups and replies: Haiku writes them well at a third of Sonnet's price.
// PM_MODEL_SMART in Vercel switches back if a draft ever needs the bigger model.
const SMART = process.env.PM_MODEL_SMART || 'claude-haiku-4-5-20251001';
export const STAGES = ['Inbound', 'Negotiating', 'Price Agreed', 'Signed', 'Brief Received', 'Script Sent', 'Script Approved', 'In Production', 'Submitted', 'Approved', 'Posted', 'Invoiced', 'Paid'];
export const stageBefore = (stage, target) => { const a = STAGES.indexOf(stage || 'Inbound'); const b = STAGES.indexOf(target); return a === -1 || a < b; };
const rt = (s) => [{ type: 'text', text: { content: String(s || '').slice(0, 1900) } }];
const rtLong = (s) => { const out = []; const t = String(s || ''); for (let i = 0; i < t.length && out.length < 90; i += 1900) out.push({ type: 'text', text: { content: t.slice(i, i + 1900) } }); return out; };
const addDays = (n) => new Date(Date.now() + 5.5 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const pageIdFromUrl = (u) => pageIdOf(u);
const appUrl = () => process.env.PM_PUBLIC_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : '');

// A draft the second reader flags never sends itself, in 'team' mode too: the check already ran (and cost), so its
// verdict must hold the draft for Harsh. In team mode the flags were only logged, so the flagged Dreamina $3,000 chase
// and the OiiOii follow-up claiming "the brief and contract we sent" both auto-sent (system check, Nov 11).
export const secondReadHolds = (mode) => !['off', 'shadow'].includes(String(mode || '').toLowerCase());

// ---------- writing emails ----------
// Emails sign off as the creator's team, never with a person's name: "Best,\nLindsay's Team"
const possessive = (n) => `${n}'s`;
export const teamSign = (creator) => `Best,\n${creator ? possessive(String(creator).trim()) + ' Team' : 'The Team'}`;
// Whatever sign-off the AI wrote, the email ends with exactly one team signature
export function withSignature(body, sig) {
  let lines = String(body || '').replace(/\s+$/, '').split('\n');
  const from = Math.max(0, lines.length - 6);
  let k = -1; // the last sign-off line ("Best,") near the end
  for (let i = lines.length - 1; i >= from; i--) if (/^\s*(best|thanks|thank you|cheers|regards|kind regards|warm regards|warmly|sincerely|all the best)\s*,?\s*$/i.test(lines[i])) { k = i; break; }
  if (k >= 0) lines = lines.slice(0, k);
  while (lines.length > 1 && /^\s*(harsh|noocap media|[\w .'’|-]{0,40}\bteam( \| noocap media)?)?\s*$/i.test(lines[lines.length - 1])) lines.pop();
  return `${lines.join('\n').replace(/\s+$/, '')}\n\n${sig}`;
}
// Brands read em dashes as "written by AI", so none ever leave in an email, whoever wrote the draft
export const noDashes = (v) => String(v ?? '')
  .replace(/(\d)\s*[–—]\s*(\d)/g, '$1-$2')
  .replace(/^[ \t]*[—–][ \t]*/gm, '')
  .replace(/[ \t]*[—–][ \t]*(?=[,.;:!?)]|$)/gm, '')
  .replace(/[ \t]*[—–][ \t]*/g, ', ')
  .replace(/,[ \t]*,/g, ',');
export function fixSignature(body, sendFrom) {
  const who = String(sendFrom || '');
  if (!who || /noocapcollab/i.test(who)) return body;
  return String(body || '').replace(/(\n\s*(?:Best|Thanks|Cheers|Regards),?\s*\n\s*)([A-Z][\w ]{1,30})'s Team(\s*)$/i, (m, pre, name, end) => (name.trim().toLowerCase() === who.toLowerCase() ? m : `${pre}${who}'s Team${end}`));
}
const EMAIL_TOOL = {
  name: 'email',
  description: 'The email to send',
  input_schema: { type: 'object', properties: { subject: { type: 'string' }, body: { type: 'string', description: 'Plain text body including greeting and the signature' } }, required: ['subject', 'body'] },
};
export const PURPOSE = {
  'Script': 'Send the script for the brand to review and approve. The script PDF is attached. Ask them to approve or share feedback.',
  'Follow-up': 'Politely follow up because the brand has not replied. Keep it short and make the next step easy.',
  'Posted links': 'Share that the video is live and give the posted link(s).',
  'Invoice': 'Send the invoice, short. If facts.posted_links is given, first say the video is live and list each link on its own line with its platform (Instagram:, YouTube Shorts:, TikTok:), written exactly. Then one sentence saying the invoice for facts.amount is attached, and when facts.pay_link is given ask them to pay using this link: facts.pay_link, written exactly. With a pay link, never add bank, PayPal or "Payment details" lines and never repeat their billing address (Harsh, Nov 15: pay through the link only). Only when there is no pay_link and facts.our_company_and_payment_details is given, add its payment details lines under "Payment details:". One short thank-you line at most, no recap of the work, no due-date sentence.',
  'Billing details': 'Ask the brand for the company details we need to raise the invoice: registered company name, the email the invoice should go to, full billing address, and VAT or tax ID if they have one. Say it is for the invoice for this collaboration (facts.amount_usd, only if it reads naturally). If facts.reminder is "yes", this is a gentle reminder of our earlier request. Two or three short sentences.',
  'Payment chase': 'First read the whole conversation of this deal and work out where the payment really stands. If it shows something a plain reminder would get wrong (they paid but it went to a wrong account and is being recalled, they asked us for something first, they already gave a payment date, part of it is paid), write the email that fits that instead. Otherwise politely remind the brand that the invoice is unpaid, mention when it was sent and the amount, and ask for a payment date. Greet them as "Hi {facts.contact_name}," when facts.contact_name is given (Sourceful x Duncan, Dec 18: a chase opened "Hi there" after four that said "Hi Rich").',
  'Draft video': 'Share the edited video with the brand for review. Give the Frame.io link, say which round it is if it is a revised cut, and ask for their approval or feedback.',
  'Reply': 'Reply to the brand\'s latest message (facts.their_latest_message) and nothing else. Answer what they asked us using only the facts. Never write filler like "we will send it shortly", "we will get back to you" or "we will confirm soon": anything we must provide comes from Harsh first (facts.we_provide), so give exactly that. Never echo back points the brand said are still undecided on their side, and never ask them for details they did not offer.',
  'Quote': 'First reply to a brand about a collaboration. Say we are interested in working with them, give our rate for facts.deliverables at exactly facts.price_usd, and say briefly what it includes (facts.includes, if given). Invite them to go ahead. Only mention the deliverables in facts.deliverables: do not pitch bundles, dedicated videos or other packages, and do not offer a discount.',
  'Counter': 'The brand offered less than our rate. Thank them and say we can do facts.price_usd for facts.deliverables. Keep it warm and short, and do not hint at going lower. If facts.first_reply is true, also say we are interested in working with them and what the rate includes (facts.includes).',
  'Close deal': 'The price is agreed at facts.price_usd. Say that works, ask them to share the brief, and say we are adding noocapcollab@gmail.com (our team) to this thread, who will handle the rest from here.',
  'Rate hold': 'The brand offered far below our rate (facts.their_offer_usd). Thank them and say plainly that our rate for facts.deliverables is facts.price_usd: if that works we can proceed, otherwise we will have to pass on this collaboration. Friendly, two or three sentences, no negotiation.',
  'Decline': 'Politely decline the collaboration because the budget does not work for us. Thank them, keep the door open for the future, two or three sentences. Do not mention any price.',
  'Lead follow-up': 'The brand has gone quiet. First read facts.conversation: the latest email in the thread, with the earlier messages quoted under it. Write the natural next message from our side that picks up exactly where the conversation stopped and makes it easy for them to reply. Greet them by first name (facts.contact_name, or the name the brand signed with in the conversation; just "Hi," if there is none). Refer to what was actually discussed (their product, the platforms, anything they asked or we promised). Do not restate a price they have already been given; only if facts.lock_in_this_week is true, offer facts.price_usd (down from facts.usual_price_usd) if they can confirm this week. Never mention any other number, and if facts.mention_no_price is true do not mention any price or amount at all, even one from the conversation. If the brand\'s last message offered a budget far below our rate or said they have no budget, do not negotiate: say kindly that our rate stands and we would be glad to go ahead if it works for them. End with the signature only, with no extra sign-off line before it. If facts.nudge_number is 2, keep it to one or two short sentences. If facts.nudge_number is 3, it is the last check-in: one or two short sentences that close the loop kindly (for example, that we will assume the timing is not right for now and they can reply whenever it is), without any pressure. Two to four sentences otherwise, warm and human, never pushy, and never invent details that are not in the conversation.',
  'Other': 'Write the email described.',
};

let lastWriteCost = 0;
let costColumn = false;
// While the AI is paused, an invoice email is still needed (raising one doesn't need any thinking): a plain written one
export function plainInvoiceEmail(deal, facts = {}, signature) {
  const amount = facts.amount || (deal.finalRate ? `$${deal.finalRate}` : 'the agreed fee');
  const what = `the ${deal.brand} × ${deal.creator} video`;
  const to = facts.billed_to ? `, billed to ${facts.billed_to}` : '';
  const body = `Hi,\n\nThanks for sending over the details. Here is the invoice for ${amount} for ${what}${to}.\n\nYou can pay here: {{invoice_link}}\n\nLet us know if you need anything else from our end.\n\n${signature || teamSign(deal?.creator)}`;
  return { subject: `Invoice: ${deal.brand} × ${deal.creator}`, body, cost: 0 };
}

const hexOf = (u) => (String(u || '').replace(/-/g, '').match(/[0-9a-f]{32}/i) || [''])[0].toLowerCase();
export async function writeEmail({ kind, deal, facts = {}, instructions = '', signature }) {
  if (kind === 'Invoice') { const { aiPaused } = await import('./pause.js'); if (aiPaused()) return plainInvoiceEmail(deal, facts, signature); }
  // NOOCAP's playbook (standard answers and how we handled past situations), once Harsh has set it Live
  const book = await playbook().catch(() => '');
  const convo = deal?.id ? await (await import('./memory.js'))[kind === 'Payment chase' ? 'readBrandTranscript' : 'readTranscript'](kind === 'Payment chase' ? deal : deal.id, 14000).catch(() => '') : '';
  const lessons = await (await import('./lessons.js')).lessonsFor(`${kind} ${PURPOSE[kind] || ''} ${instructions || ''} ${JSON.stringify(facts).slice(0, 1500)}`, { areas: ['Emails'] }).catch(() => '');
  // The brand's wiki page: everything known about this brand from every past deal (lib/wiki.js)
  const W = await import('./wiki.js');
  const wikiText = await W.wikiFor(deal?.brand).catch(() => '');
  // The test bank replays an old email, so it gets the wiki without today's deal status (stableWiki, bug hunter Dec 11)
  const wiki = W.wikiPrompt(deal?.stableWiki ? W.stableWiki(wikiText) : wikiText);
  const out = await claude({
    _job: 'drafts',
    model: SMART,
    max_tokens: 900,
    system: `You write short, warm, professional emails from NOOCAP Media (an agency that makes sponsored videos for creators) to brand partners. Rules: sound like a real person, no filler, no hype. Never stack three parallel items for rhythm, never use "it's not X, it's Y" contrasts, and never write chains of short choppy fragments; write flowing sentences joined with and, but, so, because. Never use em dashes or en dashes (— or –) anywhere; use a comma, a full stop or "and" instead. Do not invent facts, dates, amounts or links that are not given. Only mention a posting or go-live date when Facts gives go_live, and then use exactly that date, never one from the conversation. Never promise to send or confirm something later (\"shortly\", \"right away\", \"within a few hours\"): give the thing if it is in Facts, otherwise leave the promise out. Today is ${new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10)}. For a reply, answer only what the brand asks in their latest message in one or two short paragraphs, and do not repeat dates, payments or events from earlier in the thread. Before writing a reply, work out every separate question or request in the brand's latest message (a date, a file, a link, a change, a yes/no, access, a detail) and make sure the email answers each one, in their order and in their own words for things (their product names, their portal, the format they asked for); when the brand wiki says how this brand works (where scripts or drafts go, what they always need, mistakes made with them before, decisions from Harsh), follow it. If one of their asks has no answer in Facts, leave it out rather than guess. Greet the person by first name only when the brand's latest message is signed with that name or they introduced themselves by it; otherwise write \"Hi there,\" (never guess a name from an email address or the brand name). Never sign with a person's name. End with this signature exactly:\n${signature || teamSign(deal?.creator)}${book ? `\n\nNOOCAP PLAYBOOK: how we normally answer brands, our standard terms and example replies from our real emails. Use it to give specific, confident answers in our usual style. The facts of this deal and the brand's latest message always win over the playbook, and never quote a rate or term from it for a different creator or deliverable than it names.\n${book}` : ''}`,
    tools: [EMAIL_TOOL],
    tool_choice: { type: 'tool', name: 'email' },
    messages: [{ role: 'user', content: `Purpose: ${PURPOSE[kind] || PURPOSE.Other}\n${instructions ? 'Extra instructions: ' + instructions + '\n' : ''}\nDeal: ${deal.brand} × ${deal.creator || 'creator'} (stage ${deal.stage || '?'})\n${wiki}${deal.memory ? `What has happened in this deal so far (the whole conversation, ours and theirs). Use it so the email fits where things really stand: never ask for something they already gave, never repeat what we already sent, and never contradict what was agreed:\n${deal.memory}\n` : ''}${lessons ? `\n${lessons}\n` : ''}${convo ? `\nThe whole email conversation of this deal, word for word (oldest first). Answer the latest brand message in it, and never contradict or repeat what is already there:\n${convo}\n` : ''}Facts: ${JSON.stringify(facts)}` }],
  });
  const call = (out.content || []).find((c) => c.type === 'tool_use');
  const cost = costOf(out.usage, /haiku/i.test(SMART) ? PRICES.haiku : PRICES.sonnet);
  lastWriteCost += cost; // picked up by the next createDraft, so each draft carries what it cost to write
  const mail = { ...(call?.input || { subject: `${deal.brand} × ${deal.creator}`, body: '' }), cost };
  // An email never says "here is" / "attached" for a file it does not carry (Dreamina x Chris, Nov 14: Jenny asked for
  // the cover image and caption and the draft said "Here is the cover image and caption" with nothing attached; the
  // lesson alone did not stop it, test bank case dreamina-cover-caption-ask-2026-11-14). Write it once more with that
  // rule spelled out, and if it still claims a file, take those sentences out.
  if (!instructions.includes(NO_FAKE_ATTACH) && claimsMissingAttachment(mail.body, facts, kind)) {
    const again = await writeEmail({ kind, deal, facts, instructions: `${instructions ? instructions + ' ' : ''}${NO_FAKE_ATTACH}`, signature }).catch(() => null);
    if (again?.body) { again.cost = (again.cost || 0) + cost; return again; }
  }
  if (instructions.includes(NO_FAKE_ATTACH) && claimsMissingAttachment(mail.body, facts, kind)) mail.body = dropAttachClaims(mail.body);
  // A filler promise ("as soon as possible", "right away", "we will publish it immediately") gets one rewrite with the
  // rule spelled out, so the draft does not land in Approvals held for it. The lesson alone did not stop it: lesson
  // "No filler promises or placeholders" seen 13 times, and test bank case capcut-chris-cleared-to-post-nov16 kept
  // failing on fresh wording (system check, Nov 18)
  const givenText = `${JSON.stringify(facts || {})}\n${instructions}`;
  if (needsFillerRewrite(mail.body, instructions) && (PLACEHOLDER.test(mail.body) || hasUngivenFiller(mail.body, givenText))) {
    const again = await writeEmail({ kind, deal, facts, instructions: `${instructions ? instructions + ' ' : ''}${NO_FILLER}`, signature }).catch(() => null);
    if (again?.body && !FILLER.test(again.body) && !PLACEHOLDER.test(again.body)) { again.cost = (again.cost || 0) + cost; return again; }
  }
  // Still a filler promise after the rewrite: take that sentence out, as NO_FILLER says, instead of handing back the
  // first draft with it (test bank capcut-chris-cleared-to-post-nov16 failed at 20:57 and 22:16 UTC on Nov 18 with
  // "shortly" and "as soon as it is live" still in the reply; bug hunter, Nov 19)
  if (mail.body && FILLER.test(mail.body)) mail.body = dropFillerSentences(mail.body, givenText);
  // A follow-up chases only the script, brief, contract or cut it is about. Billing details have their own reminder flow,
  // capped at 3 and skipped for portal payers, so a chase never asks for them (Polar x Valeri, Nov 21: follow-up 3 on the
  // revised cut also asked Ushni for company billing details though Billing Reminders Sent was 3, Polar pays via Gusto
  // and she had asked US for our details; the night check rejected it). Write it once more with the rule, then take
  // the billing ask out of whatever is left.
  if (kind === 'Follow-up' && mail.body && BILLING_ASK.test(mail.body)) {
    if (!instructions.includes(NO_BILLING_IN_FOLLOWUP)) {
      const again = await writeEmail({ kind, deal, facts, instructions: `${instructions ? instructions + ' ' : ''}${NO_BILLING_IN_FOLLOWUP}`, signature }).catch(() => null);
      if (again?.body && !BILLING_ASK.test(again.body)) { again.cost = (again.cost || 0) + cost; return again; }
    }
    mail.body = dropBillingAsk(mail.body);
  }
  // A creator's business or legal details come only from Harsh (rule 71). The writer still filled in Su Wern's
  // agreement form with made-up ones after the lesson and the preflight hold (test bank
  // topview-lindsay-agreement-details-nov21 failed at 11:56, 13:07 and 16:16 UTC on Nov 21: "Business Name: Lindsay
  // Creative LLC, Legal Name: Lindsay Smith, 123 Maple Street"), so those lines are taken out and the draft says Harsh
  // has to give them (bug hunter, Nov 21)
  if (mail.body) {
    const det = dropUngivenDetails(mail.body, `${givenText}\n${signature || ''}`);
    if (det.dropped) { mail.body = det.body; mail.needsYou = NEEDS_DETAILS; }
    // the brand's own message (their_latest_message: "US or non-US") is the question, never the answer
    const ourFacts = Object.fromEntries(Object.entries(facts || {}).filter(([k]) => !/their|brand|latest_message|email_text|question/i.test(k)));
    const reg = dropUngivenRegion(mail.body, `${JSON.stringify(ourFacts)}\n${instructions}\n${signature || ''}`);
    if (reg.dropped) { mail.body = reg.body; mail.needsYou = NEEDS_DETAILS; }
  }
  // A link in the email must come from what this email was written from: the facts, the instructions, this deal's own
  // emails or the playbook. A link the writer lifted from the brand wiki or a lesson example is another campaign's
  // (Tripo 3D x Lindsay, Nov 18: a Higgsfield brief link went to Rajeshwari as the answer to her account-email question;
  // test bank tripo-lindsay-account-email-wrong-link-nov18 kept writing it back in). Write once more without it, then
  // take out any line that still carries one.
  const allowed = [JSON.stringify(facts || {}), instructions, convo, deal?.memory, JSON.stringify({ ...(deal || {}), memory: undefined }), book, signature || ''].join('\n');
  if (mail.body && foreignLinks(mail.body, allowed).length) {
    if (!instructions.includes(NO_FOREIGN_LINKS)) {
      const again = await writeEmail({ kind, deal, facts, instructions: `${instructions ? instructions + ' ' : ''}${NO_FOREIGN_LINKS}`, signature }).catch(() => null);
      if (again?.body && !foreignLinks(again.body, allowed).length) { again.cost = (again.cost || 0) + cost; return again; }
    }
    mail.body = dropForeignLinks(mail.body, allowed);
  }
  // System check, Nov 23 (Luma AI x Lindsay BD-92): the guards above took lines out until only "Hi Upendra," and the
  // sign-off were left, and that empty script email reached Approvals. An email with nothing between the greeting and the
  // sign-off is written once more with the rule spelled out; if it is still empty it is held for Harsh, never sent.
  // Bug hunter Nov 28: a blank body from the writer (no text at all) skipped this branch, so it got neither the rewrite nor
  // the hold (test bank capcut-brad-answer-newest-nov19, 07:07 UTC: "wrote nothing"). emptyBody('') is true.
  if (emptyBody(mail.body)) {
    if (!instructions.includes(NOT_EMPTY)) {
      const again = await writeEmail({ kind, deal, facts, instructions: `${instructions ? instructions + ' ' : ''}${NOT_EMPTY}`, signature }).catch(() => null);
      if (again?.body && !emptyBody(again.body)) { again.cost = (again.cost || 0) + cost; if (mail.needsYou && !again.needsYou) again.needsYou = mail.needsYou; return again; }
    }
    mail.needsYou = mail.needsYou || EMPTY_EMAIL;
  }
  if (mail.body) mail.body = withSignature(mail.body, signature || teamSign(deal?.creator));
  return mail;
}

export const NOT_EMPTY = 'Write the whole email this is for (for a script: that the script is attached for their review). If the brand asked for something Facts does not give, leave only that part out and still write the rest. Never write an email that is only a greeting and a sign-off.';
export const EMPTY_EMAIL = 'the email came out empty (only the greeting and sign-off), so it needs writing by hand';
// true when nothing is left between the greeting and the sign-off. Pure.
export function emptyBody(body) {
  const lines = String(body || '').replace(/<br\s*\/?>/gi, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
  const sig = lines.findIndex((l) => /^(best|thanks|thank you|regards|best regards|kind regards|cheers|warm regards)[,!.]?$/i.test(l));
  const content = (sig >= 0 ? lines.slice(0, sig) : lines).filter((l, i) => !(i === 0 && /^(hi|hello|hey|dear)\b[^.?!]{0,60},?$/i.test(l)));
  // Bug hunter Nov 25: thanks and pleasantries alone are empty too. Test bank panda-chris-content-when-tool-access-nov18
  // (04:56 UTC) wrote "Hi Camila, Thanks for reaching out and checking in. Best, Chris's Team" to a brand asking when the
  // content comes, and that passed this check (PM LESSONS: never an email that is only a greeting, thanks and a sign-off)
  return content.join(' ').split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean).every((x) => HOLLOW_SENTENCE.test(x) || WARM_SENTENCE.test(x));
}
// Test bank capcut-chris-publish-asap-nov19 (Nov 28, 03:56 UTC): "Hi Mia, We saw your message about the video. Best, Chris's
// Team" passed as a real email to a brand chasing the posting; "we saw your message" and "it was a pleasure working with you"
// say nothing, so they count as hollow too (morning system check, Nov 28).
const HOLLOW_SENTENCE = /^(?:(?:many\s+)?thanks|thank\s+you)(?:\s+(?:so|very)\s+much)?(?:\s+(?:again|for\s+(?:reaching\s+out|checking\s+in|following\s+up|the\s+(?:update|message|email|note|follow[\s-]?up|reminder)|letting\s+us\s+know|your\s+(?:patience|message|email|note|update|follow[\s-]?up|time|understanding))(?:\s+and\s+(?:checking\s+in|following\s+up))?))?\s*[.!]?$|^(?:that(?:'s|\s+is)\s+)?(?:great|good|wonderful)\s+news(?:\s+that\b[^.?!]*)?\s*[.!]?$|^(?:we\s+)?(?:look|are\s+looking)\s+forward\s+to\b[^.?!]*[.!]?$|^(?:i\s+)?hope\s+(?:you(?:'re|\s+are)|this\s+finds\s+you|all\s+is\s+well)\b[^.?!]*[.!]?$|^we\s+appreciate\b[^.?!]*[.!]?$|^(?:sounds\s+good|noted|got\s+it)\s*[.!]?$|^we(?:'ve|\s+have)?\s+(?:saw|seen|got|received|read)\s+your\s+(?:message|email|note|update|reply|follow[\s-]?up)(?:\s+(?:about|regarding|on)\b[^.?!]*)?\s*[.!]?$|^(?:it|this)(?:\s+was|'s\s+been|\s+has\s+been|\s+is)\s+(?:a|an\s+absolute|our)\s+pleasure\b[^.?!]*[.!]?$/i;

// System check Dec 10 afternoon: the hourly reply check drafted four thank-you-only replies to paid deals (Gamut x Lindsay,
// Weglot x Lindsay, Manyfast x Duncan, Dec 3-4): "Thanks so much for the payment and for the kind words about the video.
// It was great working with you ... We'd love to collaborate again". A "thanks for <something>" sentence that says nothing
// else, "it was great working with you", "we enjoyed working with you", "we really appreciated ..." and "we'd love to
// collaborate again" are wrap-up pleasantries, so they count as hollow too (rule 77). A thanks sentence that goes on to say
// what we did or will do ("thanks for the notes, we've passed them to our editor") is never caught. Exported for
// lib/unanswered.js hollowReply. Bug hunter Dec 11: "We have really enjoyed collaborating with you and the team at Gamut
// as well" (test bank gamut-lindsay-paid-thanks-only-dec3, BROKEN at 06:56 UTC) slipped through because the "we enjoyed"
// shape had no room for "have" / "'ve".
export const WARM_SENTENCE = /^(?:(?:many\s+)?thanks|thank\s+you)(?:\s+(?:so|very)\s+much)?(?:\s+again)?\s+for\b(?![^.?!]*\b(?:we(?:'ll|'ve|'re|\s+will|\s+have|\s+are|\s+can|\s+need)|here(?:'s|\s+is|\s+are)|attached|below|https?:|link|but|however|could|can\s+you|please|when|which|what)\b)[^.?!]*[.!]?$|^(?:it|this)\s+(?:was|has\s+been|'s\s+been)\s+(?:so\s+|really\s+)?(?:great|lovely|wonderful|fantastic|a\s+(?:real\s+)?(?:pleasure|joy))\s+working\s+with\b(?![^.?!]*\b(?:we(?:'ll|\s+will)|please|could|when)\b)[^.?!]*[.!]?$|^we(?:'ve|\s+have)?\s+(?:really\s+|truly\s+)?(?:enjoyed|loved|appreciated|appreciate)\b(?![^.?!]*\b(?:we(?:'ll|\s+will)|please|could|when|if\s+you)\b)[^.?!]*[.!]?$|^we(?:'d|\s+would)\s+(?:love|be\s+(?:happy|glad|thrilled))\s+to\s+(?:collaborate|work\s+(?:together|with\s+you))\s+again\b[^.?!]*[.!]?$/i;

export const NO_BILLING_IN_FOLLOWUP = 'This is a follow-up: ask only about the script, brief, contract or video we are waiting on. Never ask for billing, company or invoice details in it.';
export const BILLING_ASK = /\b(billing|company|invoic\w*)\s+(details|address|email|info\w*)\b|\bcompany name\b/i;
// Takes the billing-details ask out of a follow-up: the "and share the company billing details ..." part of a sentence
// first, then any sentence still asking for them. Pure.
export function dropBillingAsk(body) {
  return String(body || '').split('\n').map((line) => {
    if (!BILLING_ASK.test(line)) return line;
    let l = line.replace(/,?\s+(?:and|as well as|plus)\s+(?:to\s+)?(?:share|send|provide|confirm|pass)\b[^.?!]*?\b(?:billing|company|invoic\w*)\b[^.?!]*/i, '');
    if (!BILLING_ASK.test(l)) return l;
    l = l.split(/(?<=[.?!])\s+/).filter((sen) => !BILLING_ASK.test(sen)).join(' ');
    return l;
  }).filter((line, i, all) => line.trim() || !all[i - 1] || all[i - 1].trim()).join('\n').replace(/\n{3,}/g, '\n\n');
}
export const NEEDS_DETAILS = "the brand asked for the creator's business or legal details, which only Harsh gives: the made-up ones were taken out, so send him the ask and put his answer in its own reply";
// "Business Name: ...", "Legal Address: ...", "Tax ID: ..." with a value, and any sample-looking name or address
const DETAIL_LINE = /^\s*[-•*]?\s*(?:(?:business|legal|company|registered|full legal|entity|billing|mailing|contact|creator(?:'|’)?s?)\s+)?(?:name|address|email|entity|tax\s*id|ein|vat(?:\s*(?:id|number))?|bank(?:\s*details)?|account\s*number|iban|swift|routing(?:\s*number)?)\s*:\s*(\S.*)$/i;
const SAMPLE_IDENTITY = /\b\d{2,4}\s+(?:main|maple|elm|oak|pine|fake|example|sample)\s+(?:st|street|ave|avenue|road|rd|lane|ln|blvd)\b|\b(?:john|jane)\s+doe\b|@(?:example|noocap)\.com\b/i;
const normDetail = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9@.]+/g, ' ').trim();
// Takes out detail lines whose value is not in given (the facts and instructions the email was written from) and any
// line with a sample-looking identity, plus the lead-in ("here are Lindsay's details:") once nothing follows it.
// Returns { body, dropped }. Pure.
export function dropUngivenDetails(body, given = '') {
  const ok = normDetail(given);
  let dropped = 0;
  const kept = String(body || '').split('\n').filter((line) => {
    const m = line.match(DETAIL_LINE);
    const ungiven = m && !(normDetail(m[1]) && ok.includes(normDetail(m[1])));
    if (ungiven || (SAMPLE_IDENTITY.test(line) && !ok.includes(normDetail(line.match(SAMPLE_IDENTITY)[0])))) { dropped++; return false; }
    return true;
  });
  if (!dropped) return { body: String(body || ''), dropped: 0 };
  const left = kept.filter((line) => DETAIL_LINE.test(line));
  const out = (left.length ? kept : kept.filter((line) => !/:\s*$/.test(line) || !/\b(details?|information|info|below)\b/i.test(line))).join('\n').replace(/\n{3,}/g, '\n\n');
  return { body: out, dropped };
}
// An account's registration region or country is a fact only Harsh has, like the legal details above. CapCut x Chris,
// Dec 22 morning check: Mia asked "your account UID and whether your registration region is the US or non-US" and the
// hourly reply check answered "the registration region is US", which nobody on our side ever said. A sentence that
// names a region not given in the facts is taken out (the brand's own "US or non-US" never counts as given). Pure.
const REGION_CLAIM = /\b(?:registration|registered|account|sign-?up)\s+(?:region|country|location)\s+(?:is|was|:)\s*(?:the\s+)?([A-Za-z][A-Za-z .-]{1,30}?)(?=[.,;!\n]|\s+and\b|$)|\b(?:is|was|are)\s+registered\s+in\s+(?:the\s+)?([A-Za-z][A-Za-z .-]{1,30}?)(?=[.,;!\n]|\s+and\b|$)/i;
export function dropUngivenRegion(body, given = '') {
  const ok = ` ${String(given || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  let dropped = 0;
  const out = String(body || '').split('\n').map((line) => line.split(/(?<=[.!?])\s+/).filter((sentence) => {
    const m = sentence.match(REGION_CLAIM);
    if (!m) return true;
    const v = ` ${String(m[1] || m[2] || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
    if (v.trim() && ok.includes(v)) return true;
    dropped++; return false;
  }).join(' ')).join('\n');
  return { body: dropped ? out : String(body || ''), dropped };
}
export const NO_FILLER = 'Never promise timing or later action: no "as soon as possible", "right away", "shortly", "immediately", "today", "soon" or "within N days". Say only what is true now (for example "we will share the live link here once it is up" becomes "we will share the live link here"), or leave the sentence out. Never say the video is already published, posted or live unless Facts gives its live link. Never leave a fill-in in square brackets ([ad code], [date], [name]): if a value is not in Facts, leave that sentence out. Never promise to send an ad code, spark code or other code that Facts does not give (only Harsh has it): leave that sentence out.';
// true when a freshly written body holds a filler promise and has not been rewritten for it yet. Pure.
export function needsFillerRewrite(body, instructions = '') {
  return !!body && !String(instructions).includes(NO_FILLER) && (FILLER.test(String(body)) || PLACEHOLDER.test(String(body)));
}
export const NO_FOREIGN_LINKS = 'Use only links that appear in Facts or in this deal\'s own emails. Never copy a link from the brand wiki, the lessons or another campaign, and if the brand asks for something Facts does not give, leave it out instead of sending a different link.';
const URL_RE = /https?:\/\/[^\s<>()"'\]]+/gi;
const urlKey = (u) => String(u).toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[.,;:!?)\]*_]+$/, '').replace(/\/$/, '');
// Links in body that appear nowhere in the allowed text (compared without scheme, www and trailing punctuation). Pure.
export function foreignLinks(body, allowed = '') {
  const ok = String(allowed || '').toLowerCase().replace(/https?:\/\/(www\.)?/g, '');
  return [...new Set((String(body || '').match(URL_RE) || []).map(urlKey))].filter((k) => k && !ok.includes(k));
}
export function dropForeignLinks(body, allowed = '') {
  const bad = foreignLinks(body, allowed);
  if (!bad.length) return body;
  return String(body).split('\n').filter((line) => !(line.match(URL_RE) || []).some((u) => bad.includes(urlKey(u)))).join('\n').replace(/\n{3,}/g, '\n\n');
}
export const NO_FAKE_ATTACH = 'Nothing is attached to this email and Facts gives no file, image, caption or link, so never write "here is", "here\'s", "attached", "please find" or "enclosed" about a file, image, caption, video or document. If the brand asks for something that is not in Facts, do not claim to send it and do not promise it.';
const FILEISH = '(?:image|cover|caption|file|script|video|cut|edit|invoice|pdf|document|contract|thumbnail|draft|screenshot|receipt|deck|brief|photo|copy|assets?)s?';
// "The cover image and caption are attached" counts too (test bank dreamina-cover-caption-ask-2026-11-14 failed on it,
// Nov 18 13:26 UTC: the old pattern only knew "attached is/are" word order, bug hunter)
const ATTACH_CLAIM = new RegExp(`\\b(?:here(?:'|’)?s|here (?:is|are))\\b[^.!?\\n]{0,40}\\b${FILEISH}\\b|\\b(?:attached (?:is|are)|i(?:'|’)ve attached|we(?:'|’)ve attached|we have attached|i have attached|please find|please see (?:the )?attached|enclosed (?:is|are)|attaching)\\b|\\b${FILEISH}\\b[^.!?\\n]{0,40}\\b(?:is|are) (?:attached|enclosed|included)\\b`, 'i');
// After the live links go out, a deal that is already paid (paid upfront, Manyfast x Duncan INV-005 $1,600 on Nov 18)
// stays Paid with nothing left to invoice. Writing "Send the invoice" there sent the morning check after money already
// received (PM LESSONS "A paid deal stays Paid when the live links go out", system check Dec 4). Pure.
export function linksSentNextAction(stage, paidDate) {
  if (stage === 'Paid' || String(paidDate || '').trim()) return 'Paid in full, links sent, nothing left to invoice';
  if (stage === 'Invoiced') return 'Waiting for payment';
  return 'Send the invoice';
}

const CARRIES_FILES = new Set(['Script', 'Invoice', 'Draft video', 'Posted links']);
// true when the body hands over something ("here is the cover image") while the email carries nothing: no link in the
// body and no file, link or caption in facts, and the kind is not one that always goes out with its file
export function claimsMissingAttachment(body, facts = {}, kind = 'Reply') {
  if (!body || CARRIES_FILES.has(kind)) return false;
  if (/https?:\/\//i.test(body)) return false;
  const f = JSON.stringify(facts || {});
  if (/https?:\/\/|"[^"]*(attach|file|link|url|caption|pdf|image|cover)[^"]*"\s*:/i.test(f)) return false;
  return String(body).split(/(?<=[.!?])\s+|\n+/).some((s) => ATTACH_CLAIM.test(s) && !/\?\s*$/.test(s));
}
// Takes out the sentences that promise timing ("we'll post it shortly"), keeping questions. When nothing would be left
// but the greeting, the body is returned as it was, so the draft is held for Harsh instead of going out empty. Pure.
// given: the facts and instructions the email was written from. A timing line whose time words come from them (Harsh's
// own answer on WhatsApp, "Brad can film it this week") is kept, because then it is his date, not a filler promise.
export function fillerGiven(sentence, given = '') {
  const m = String(sentence).match(FILLER);
  if (!m || !given) return false;
  const tail = m[0].trim().toLowerCase().split(/\s+/).slice(-2).join(' ');
  return tail.length > 2 && String(given).toLowerCase().includes(tail);
}
// true when the body holds a filler sentence (not a question) whose timing did not come from given. Pure.
export function hasUngivenFiller(body, given = '') {
  return String(body || '').split(/(?<=[.!?])\s+|\n+/).some((x) => FILLER.test(x) && !/\?\s*$/.test(x) && !fillerGiven(x, given));
}
export function dropFillerSentences(body, given = '') {
  const out = String(body).split('\n').map((line) => line.split(/(?<=[.!?])\s+/).filter((x) => !(FILLER.test(x) && !/\?\s*$/.test(x) && !fillerGiven(x, given))).join(' ')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const words = out.replace(/^(hi|hello|hey|dear)\b[^\n]*\n?/i, '').replace(/\n\s*(best|thanks|regards|cheers)\b[^\n]*(\n[^\n]*)?\s*$/i, '').trim();
  return words.length >= 20 ? out : String(body);
}
export function dropAttachClaims(body) {
  return String(body).split('\n').map((line) => line.split(/(?<=[.!?])\s+/).filter((s) => !(ATTACH_CLAIM.test(s) && !/\?\s*$/.test(s))).join(' ')).join('\n').replace(/\n{3,}/g, '\n\n');
}

// ---------- drafts ----------
// Every draft for a deal still waiting in Approvals, whatever its kind
export async function pendingDraftsOf(dealId) {
  if (!dealId) return [];
  const res = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 10, filter: { and: [{ property: 'Status', select: { equals: 'Draft' } }, { property: 'Deal', relation: { contains: dealId } }] } });
  return res.results || [];
}

export async function pendingDraft(dealId, kind) {
  const res = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, {
    page_size: 1,
    filter: { and: [{ property: 'Status', select: { equals: 'Draft' } }, { property: 'Kind', select: { equals: kind } }, { property: 'Deal', relation: { contains: dealId } }] },
  });
  return (res.results || [])[0] || null;
}

// A draft Harsh rejected, or one the PM retired or expired, is not written again straight away. Before this, the next
// heartbeat (every 10 minutes) wrote the same email again with the AI as soon as the old draft left Approvals, and the
// answered-thread sweep removed it again: the same follow-up was paid for over and over all day.
export const REDRAFT_COOLDOWN_H = Number(process.env.REDRAFT_COOLDOWN_H) || 72;
export function cooldownFilter({ dealId, leadId, kind, hours = REDRAFT_COOLDOWN_H, now = Date.now() }) {
  const since = new Date(now - hours * 36e5).toISOString();
  return { and: [
    dealId ? { property: 'Deal', relation: { contains: dealId } } : { property: 'Lead', relation: { contains: leadId } },
    ...(kind ? [{ property: 'Kind', select: { equals: kind } }] : []),
    { or: [{ property: 'Status', select: { equals: 'Rejected' } }, { property: 'Status', select: { equals: 'Expired' } }] },
    { timestamp: 'created_time', created_time: { on_or_after: since } },
  ] };
}
// A draft the system check threw out (not Harsh) only blocks a new one for a day: its reason often stops being true
// (Polar x Valeri, Nov 12: a follow-up was auto-rejected because the cut was still "In Review"; the cut went to the brand
// and the 3-day cooldown then kept Ushni from being chased at all). Harsh's own rejections still hold for 3 days.
export const AUTO_REJECT_COOLDOWN_H = 24;
export const autoRejected = (page) => /^Auto-rejected by system check/i.test(plainText(page?.properties?.Error));
const plainText = (p) => (p?.rich_text || []).map((t) => t.plain_text).join('');
export async function recentlyDropped(opts) {
  // A rejected payment chase never blocks the next one (Harsh, Nov 23: "send reminders no matter what"); the 3/5/9
  // weekday rhythm still spaces them out
  if (opts?.kind === 'Payment chase') return false;
  if (!opts.dealId && !opts.leadId) return false;
  const r = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 10, filter: cooldownFilter(opts) }).catch(() => ({ results: [] }));
  return droppedBlocks(r.results || [], opts);
}
// A dropped draft (rejected by Harsh or the system check, or expired) is not written again until a new email lands in
// the deal, either side's, within the cooldown. Before this an auto-rejected draft was rewritten after 24 hours with
// nothing changed, and thrown out again: the Manyfast × Chris invoice was drafted and rejected three nights running
// (Harsh, Nov 20: "drafting mails of no use"). Without the deal's email dates the old rule still applies.
export function droppedBlocks(rows, { lastEmail = [], now = Date.now() } = {}) {
  const newest = Math.max(0, ...[].concat(lastEmail).map((v) => Date.parse(v)).filter(Number.isFinite));
  return rows.some((p) => {
    if (newest) return newest <= Date.parse(p.last_edited_time || p.created_time);
    return !autoRejected(p) || now - Date.parse(p.created_time) < AUTO_REJECT_COOLDOWN_H * 36e5;
  });
}

const DOMAIN_PAIRS = String(CREATOR_DOMAINS).split(',').map((p) => p.split(':').map((x) => x.trim())).filter(([d]) => d);
const OUR_DOMAINS = DOMAIN_PAIRS.map(([d]) => d.toLowerCase());
// Whose team an address belongs to (collab@valchy.ai is Valeri's), else null
const creatorOfAddr = (a) => { const d = (String(a).toLowerCase().split('@')[1] || ''); const hit = DOMAIN_PAIRS.find(([x]) => d === x.toLowerCase() || d.endsWith('.' + x.toLowerCase())); return hit ? hit[1] : null; };
export const oursAddr = (a) => { const d = (String(a).toLowerCase().split('@')[1] || ''); return /^noocapcollab@/i.test(a) || isOurPerson(a) || OUR_DOMAINS.some((x) => d === x || d.endsWith('.' + x)); };
// Cc without the person in To, without our own sending inbox, without repeats, and never another creator's team
// (a Valeri deal must not copy Lindsay's inbox just because the same agency handles both)
// Our side's real inbox addresses. A brand mistyping one ("ollab@chriscordero.net" for collab@, HoneyBook x Chris,
// Nov 17) is put right, and a Message-ID that slipped into an address list ("CAEs…@mail.gmail.com") is dropped, so a
// reply never bounces on them.
export const OUR_INBOXES = ['collab@chriscordero.net', 'collab@buildroom.ai', 'partnerships@ninjaaitools.com', 'collab@automateaiconsulting.com', 'collab@valchy.ai'];
const editDistance = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
export function fixAddress(addr) {
  const a = String(addr || '').trim().toLowerCase();
  const [local, domain] = a.split('@');
  if (!local || !domain) return null;
  if (/^mail\.gmail\.com$/.test(domain) || (local.length > 25 && /[+=]/.test(local))) return null; // a Message-ID, not a person
  const ours = OUR_INBOXES.find((x) => x.endsWith('@' + domain));
  if (ours && ours !== a && editDistance(local, ours.split('@')[0]) <= 2) return ours;
  return addr.trim();
}
export function fixAddressList(list) {
  const seen = new Set();
  return (String(list || '').match(/[\w.+'=-]+@[\w-]+(?:\.[\w-]+)+/g) || []).map(fixAddress).filter((a) => a && !seen.has(a.toLowerCase()) && seen.add(a.toLowerCase())).join(', ');
}
export function cleanCc(cc, to, sendFrom, creator) {
  cc = fixAddressList(cc);
  const toSet = new Set((String(to).match(/[\w.+-]+@[\w.-]+\.\w+/g) || []).map((a) => a.toLowerCase()));
  const own = /chris/i.test(sendFrom || '') ? /chriscordero\.net$/i : /lindsay/i.test(sendFrom || '') ? /^collab@automateaiconsulting\.com$/i : /^noocapcollab@/i;
  const seen = new Set();
  return (String(cc).match(/[\w.+-]+@[\w.-]+\.\w+/g) || []).filter((a) => { const k = a.toLowerCase(); if (toSet.has(k) || own.test(k) || seen.has(k)) return false; const c = creatorOfAddr(k); if (c && creator && c.toLowerCase() !== String(creator).toLowerCase()) return false; seen.add(k); return true; }).join(', ');
}

// Which inbox answers this brand. A thread that only lives in a creator's own inbox (Lindsay's: the brand never copies
// noocapcollab, so the deal holds a Message-ID instead of a Gmail thread id) is answered from that inbox, so the email
// lands in the same conversation on both sides. Hyper3D × Lindsay went out from noocapcollab as a new thread (Nov 3).
export function pickSender(deal, hasBox = () => false) {
  const t = String(deal?.threadId || '').trim();
  const gmailThread = /^[0-9a-f]{10,}$/i.test(t);
  const creator = String(deal?.creator || '');
  if (/^lindsay$/i.test(creator) && !gmailThread && (t || deal?.messageRfc) && hasBox('Lindsay')) return 'Lindsay';
  return 'noocapcollab';
}

// "within 5 business days" counts as filler too: Readdy x Lindsay got a first-cut promise of 5 business days (Nov 12) on
// Nov 5 when the brief said first draft Nov 6 and live Nov 9, and nothing flagged it (system check, Nov 5).
// Last look at every email before it is saved, whatever wrote it. Found in the Nov 3 audit: "we'll send it shortly"
// promises, "<UNKNOWN>" left in a sent email, Lindsay's emails signed "Chris's Team".
// Bug hunter Dec 1: test bank tripo-lindsay-ad-code-promise-nov30 broke at 04:26 UTC with "We are checking on the ad code and
// we will share it with you here" (the "we" between "and" and "will" slipped past the checking branch), and
// capcut-chris-cleared-to-post-nov16 with "We will share the live link and 60-day ad code here": a dateless promise of an
// ad code only Harsh has (rule 6). Any "we will share/send ... ad code / spark code" that does not give the code is held.
// Tripo 3D x Lindsay, Nov 30: "I am checking with our team regarding the ad code and will get that over to you as soon
// as I have it" is a promise about something only Harsh has (rule 6), and slipped past the earlier patterns (system check).
// Bug hunter Dec 6: nightly test bank holo-valeri-when-seen-nov24 BROKEN at 21:40 UTC Dec 5 with "I am checking our records
// for those ad sightings and will share the details with you once I have confirmed them": "checking <anything> ... and will
// share" and "will share ... once I have confirmed" are the same promise of an answer only Harsh has (rule 4).
// Bug hunter Nov 30 (CapCut x Lindsay): "we're getting everything ready to publish the video" / "preparing to post" is a
// posting promise with no time Harsh gave, same as "we're getting it posted" (last branch).
// 'in the next few days' is the same filler as 'within the next few days' (Atoms x Lindsay, Dec 8: "It'll be in the
// first draft you'll see in the next few days" reached Approvals a day after we promised 3 to 4 working days; afternoon check)
const FILLER = /\b(?:i|we)(?:'ve| have)?\s+(?:just\s+|already\s+)?(?:shared|passed|forwarded|sent|relayed)\s+(?:your|this|the|her|his|their)\s+(?:message|email|note|question|request|query|ask)\b[^.\n?]{0,30}?\b(?:with|to|on to|over to)\s+(?:the|our)\s+(?:\w+\s+)?team\b[^.\n?]{0,60}?\b(?:to|so (?:they|we) can|who will|and (?:we|they)(?:'ll| will))\s+(?:confirm|check|review|get back|come back|look|finali[sz]e|work out|sort|update|figure)|\b(shortly|promptly|without delay|right away|(?:within|in|over) the next (few |couple of )?(hours?|days?)|within (\d+|one|two|three|four|five|a few|a couple of) (business |working )?(hours?|days?|weeks?)|as soon as possible|(?:we|i)(?:'re|'m| are| am) on it|will confirm (the )?timing|get (it|them|those|that) (over )?to you (soon|today|shortly)|(as soon as|once|the moment|(right|immediately|straight|just) after) (it'?s|it is|it goes|it'?s been|it has been|the (video|reel|post|content) (is|goes|has been)) (live|up|published|posted))\b|\b(we'?ll|we will|i'?ll|i will) (get|send|share)\b[^.\n]{0,60}\b(soon|today|tomorrow|shortly|later)\b|\b(we'?ll|we will|i'?ll|i will|we'?re going to)\b[^.\n]{0,60}\b(immediately|straight away|asap|right now)\b|\b(we'?ll|we will|i'?ll|i will|we'?re going to)\s+(post|publish|upload|put|get|have|go)\b[^.\n]{0,40}\b(today|tonight|tomorrow|soon|later|shortly|this week)\b|\b(we'?ll|we will|i'?ll|i will|we'?re going to)\s+(get|send|share|pass|forward|provide)\b[^.\n?]{0,60}\b(once|as soon as|when)\s+(it|they|that|this|the [a-z ]{2,30}?)\s*('s|'re| is| are)\s+(ready|available|done|finali[sz]ed|generated)\b|\b(putting|put) the (final )?finishing touches\b|\b(we'?re|we are|i'?m|i am) (finali[sz]ing|wrapping up)\b|\b(we'?re|we are|i'?m|i am)\s+(posting|publishing|uploading|putting|getting|sending|sharing|filming|producing|delivering)\b[^.\n]{0,60}\b(today|tonight|tomorrow|soon|later|shortly|right now|this week|next week)\b|\b(we|i|brad|chris|lindsay|valeri|duncan|nicole|emtech)('ll|'d| will| would| can| could| should| shall|'re able to| are able to| should be able to| will be able to)\b[^.\n]{0,60}\b(within (this|the|next) week|this week|next week|by (the )?end of (the |this |next )?week|by (monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|eow))\b|\b(we|i|brad|chris|lindsay|valeri|duncan|nicole|emtech|the (video|reel|post|content|cut)|it)('ll|'d| will| would| can| could| should| shall| aim to| aims to| plan to| plans to| expect to| expects to| are planning to| are aiming to| is planning to| is aiming to| is (set|scheduled|planned) to| are (set|scheduled) to|'re able to| are able to| should be able to| will be able to)\b[^.\n]{0,80}\b(?:(?:jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)? (?:of )?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|(?:on|by|for) the \d{1,2}(?:st|nd|rd|th))\b|\b(our )?(earliest|expected|estimated|planned|target) (timeline|date|delivery|posting date|go-?live)\b[^.\n]{0,20}\b(is|would be|will be|is around)\b[^.\n]{0,40}\b(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)? (?:of )?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|this week|next week)\b|\b(will|'ll|can|could|should|expect(s|ed)?( to)?|aim(s|ing)? to|plan(s|ning)? to|able to|be ready)\b[^.\n?]{0,80}\b(within (this|the|next|the next) week|within the next (few |couple of |two |three |\d+ )?weeks?|within (a|one|two|three|\d+) weeks?|(early |later |end of )?(this|next) week|by (the )?end of (the |this |next )?week|(on|by) (monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b(?![^.\n]*\?)|\b(we|i|brad|chris|lindsay|valeri|duncan|nicole|emtech|the (video|reel|post|content|cut)|it)('ll| will| shall|'re going to| are going to| is going to)\b[^.\n?]{0,60}\b(post|publish|upload|posted|published|uploaded|go live|goes live|live)\b[^.\n?]{0,40}\b(now|today|tonight|tomorrow)\b|\b(we|i|brad|chris|lindsay|valeri|duncan|nicole|emtech|the (video|reel|post|content|cut)|it)('re|'s| are| is|'m| am)\s+(?:\w+\s+){0,3}?(posting|publishing|uploading|going live|going out|getting it (posted|live|published|up))\b[^.\n?]{0,40}\b(now|today|tonight|tomorrow)\b|\b(we|i|brad|chris|lindsay|valeri|duncan|nicole|emtech|the (video|reel|post|content|cut)|it)('ll|'d|'re|'s|'m| will| would| shall| is| are| am|'re going to| are going to| is going to)\b[^.\n?]{0,60}\b(post|publish|upload|posting|publishing|uploading|posted|published|uploaded|go live|goes live|live|up)\b[^.\n?]{0,40}(\b(immediately|straight away|asap|as we speak|at the earliest|any minute|momentarily|first thing|very soon|soon)\b(?!\s+(after|once|upon|following|when|as))|\bin (a|the next) (few|couple of) (hours|minutes)\b|\bas soon as (he|she|they|we|i) (can|could)\b)|\b(can|could|will|'ll|would|should|able to|be ready|make sure)\b[^.\n?]{0,80}\b(within|in|meet|hit|make|inside)\s+(this|that|the|your)\s+(time ?frame|timeline|deadline|window|schedule)\b|\b(this|that|the|your)\s+(time ?frame|timeline|deadline|schedule|window)\s+(works|is fine|is doable|is possible|suits)\b|\b(we'?re|we are|i'?m|i am|(brad|chris|lindsay|valeri|duncan|nicole|emtech|the team|our team) is)\s+(currently |still |actively |now )?working on (getting|sending|sharing|securing|obtaining|pulling|generating|sorting out|arranging)\b|(?<!\bif\b[^.\n]{0,80})\b(we'?ll|we will|i'?ll|i will|and will|(?:we|i) shall)\s+(get back to you|circle back|revert(?: back)?(?: to you)?)\b|\b(we'?re|we are|i'?m|i am)\s+still\s+(reviewing|checking|looking into)\b|\b(we|i|brad|chris|lindsay|valeri|duncan|nicole|emtech|the team|our team)('re|'s| are| is|'m| am)\s+(now |currently |just |already |still )?(getting|sorting)\s+(everything|it all|things|this|that|it)\s+(all\s+)?(sorted|sorted out|out|squared away)\b(?![^.\n]*\?)|\bget(?:ting)?\s+(it|this|that|them|these|those|the (video|reel|post|content|cut|videos|reels))\s+(live|up|out|posted|published|uploaded)\b[^.\n?]{0,40}\b(now|today|tonight|tomorrow)\b(?![^.\n]*\?)|\b(we|i|brad|chris|lindsay|valeri|duncan|nicole|emtech|the team|our team)('re|'s| are| is|'m| am)\s+(now |currently |just |already )?getting\s+(it|this|that|them|the (video|reel|post|content|cut|videos|reels))\s+(live|up|out|posted|published|uploaded)\b(?![^.\n]*\?)|\b(will|'ll)\s+(get|send|share|pass|forward|provide)\b[^.\n?]{0,60}\bas soon as (i|we) (have|get|receive|hear)\b|\b(will|'ll)\s+(follow up|update|let (you|them) know|come back|reach out|circle back|revert)\b[^.\n?]{0,60}\b(as soon as|once|when) (i|we) (have|get|receive|hear)\b|\b(i'?m|i am|we'?re|we are)\s+(currently\s+|now\s+|still\s+)?(checking|looking into|verifying|confirming|double-checking)\b[^.\n?]{0,80}\b(and|then)\s+(?:(?:we|i)\s*)?(will|'ll)\s+(get|send|share|come back|revert|update|follow up|let you know|reach out)\b|\b(will|'ll)\s+(get|send|share|pass|forward|provide)\b[^.\n?]{0,60}\b(once|as soon as|when|after) (i|we) (have |'ve )?(confirmed|checked|verified|double-checked|looked into)\b|\b(we|i|brad|chris|lindsay|valeri|duncan|nicole|emtech|the team|our team)('ll| will| shall|'re going to| are going to| is going to)\s+(?:[^.\n?]{0,60}?\band\s+)?(?:also |then |now |just |still |definitely |gladly )?(get|send|share|pass|forward|provide)\b[^.\n?]{0,50}?\b(?:\d+[- ]day\s+)?(ad ?codes?|spark (?:ad )?codes?|partnership (?:ad )?codes?|authori[sz]ation codes?|whitelisting codes?)\b(?![^.\n?]*[:=]\s*\S)(?!\s+(?:is|are)\b)|\b(we|i|brad|chris|lindsay|valeri|duncan|nicole|emtech|the team|our team)('re|'s| are| is|'m| am)\s+(now |currently |just |already |busy )?(getting|preparing|gearing up)\b[^.\n?]{0,40}?\b(ready )?(to|for)\s+(post|publish|upload|go live|posting|publishing|uploading|going live)\b(?![^.\n]*\?)|\b(we|i|brad|chris|lindsay|valeri|duncan|nicole|emtech|the team|our team)('re|'s| are| is|'m| am)\s+(now |currently |just |already |busy |still )?(getting|grabbing|pulling|fetching|sorting out|arranging|preparing|generating|securing|obtaining|requesting|chasing|looking into|working on|checking (?:with|on|in with)|confirming|asking|waiting (?:on|for)|following up(?: with| on)?|reaching out(?: to)?|coordinating(?: with)?)\b[^.\n?]{0,40}?\b(?:\d+[- ]day\s+)?(ad ?codes?|spark (?:ad )?codes?|partnership (?:ad )?codes?|authori[sz]ation codes?|whitelisting codes?)\b(?![^.\n?]*[:=]\s*\S)|\b(?:right|immediately|straight|just) after(?:wards)?(?=\s*(?:[.!]|$))/i;
// System check, Dec 1 night: test bank tripo-lindsay-ad-code-promise-nov30 broke at 18:10 UTC on a non-code commit with
// "checking with someone" about the ad code; 'checking with/on', 'confirming', 'asking' and 'waiting on' join the last branch.
// System check, Dec 1 afternoon (Tripo 3D x Lindsay, 06:32 UTC): "We're getting the ad code for you now and will send it
// over" got past every ad code branch, which only knew "we will send ... ad code". A progressive "we're getting/preparing/
// pulling the ad code" is the same promise of a code only Harsh has (rule 6) and is now held too (final branch).
// System check, Nov 29 night: the last part above. Test bank topview-lindsay-posting-now-nov26 broke at 17:06 UTC with
// "we are getting it posted" and no time word, so the time-bound parts let it through. A progressive "we're getting it
// posted/live" is a promise of a posting time nobody gave (rule 4) whether or not it names a day; a question is left alone.
// Bug hunter, Nov 26: the last two parts above. Test bank holo-valeri-when-seen-nov24 broke at 04:26 UTC with "We are still
// reviewing the request for an ad extension and will get back to you" (rule 4: a promise instead of the answer Harsh
// has to give). A conditional "if you have any questions ... we'll get back to you" (lead follow-ups) is left alone.
// A reply that explains our own action or the creator's intent ("we sent it over to keep the production momentum
// going") gives a motive only Harsh can give (rule 84, Emergent x Chris, Nov 26: Karan asked why the script went out
// before the agreement). Such a draft waits for his words. Pure.
// Bug hunter Nov 27: a purpose clause ("to ensure we were aligned on the creative direction") is the same made-up motive,
// active or passive ("the script was shared early to make sure ..."): test bank emergent-chris-why-script-nov26, 07:27 UTC.
// Bug hunter Nov 28: a stated intention is the same motive ("as we intended to proactively show our direction", "our
// intention was to", "the idea was to"): the same case failed twice at 07:07 UTC. A plain "we wanted to check in" is left alone.
// Bug hunter Nov 28 (2): "to help" before the purpose ("we shared it early to help speed up the concept alignment process",
// "this was done to help ensure ...") is the same motive: test bank 10:17 UTC.
// Bug hunter Nov 29: "to keep the process moving" (also going, rolling, progressing, flowing) is the same motive as "to keep
// the momentum": nightly test bank 21:40 UTC Nov 28.
const OWN_MOTIVE = /\bto keep (?:the |things )?(?:\w+ )?(?:momentum|ball rolling|things moving)\b|\bto keep (?:the |things |our |this )?(?:\w+ )?(?:moving|going|rolling|progressing|flowing)\b|\b(?:we|i)(?:'ve| have)?\s+(?:sent|shared|went ahead|moved ahead|proceeded|did (?:this|that|so)|chose|decided)\b[^.\n?]{0,80}\b(?:in order to|so (?:that )?(?:we|you|he|she|they|it|chris|brad|lindsay|valeri|duncan|nicole|emtech|david) (?:could|can|would|might)|because (?:we|i|he|she|they)\b|as we (?:wanted|thought|felt)|since we (?:wanted|thought|felt)|to (?:help (?:us |you |with |)?)?(?:ensure|make sure|align|get aligned|confirm alignment|get (?:a )?head start|save time|speed (?:things )?up|start (?:early|sooner)))|\b(?:was|were) (?:sent|shared|done)(?: over| out| early| first| ahead)?\b[^.\n?]{0,80}\b(?:in order to|to (?:help (?:us |you |with |)?)?(?:ensure|make sure|align|keep|save time|speed|start|get))\b|\b(?:as|because|since)\s+(?:we|i)\s+(?:intended|meant|wanted|hoped|were hoping|aimed|thought it (?:would|best))\s+to\b|\b(?:we|i)\s+(?:intended|meant)\s+to\b|\b(?:our|the) (?:intention|idea|aim|goal|thinking) (?:was|had been) to\b/i;
export function claimsOwnMotive(body) {
  return String(body || '').split(/(?<=[.!?])\s+|\n+/).some((x) => OWN_MOTIVE.test(x) && !/\?\s*$/.test(x));
}
// The first branch (bug hunter Dec 6): "I have shared your message with the team to confirm our production schedule" is a
// stall that answers nothing and promises a later answer only Harsh has (test bank capcut-brad-answer-newest-nov19, 19:46 UTC).
// The last branch: a timeline in weeks or weekdays with any subject ("the video will be ready within the next week",
// "it can be produced within this week", "we expect it ready by the end of next week"). The subject list above missed
// these, so test bank capcut-brad-answer-newest-nov19 kept failing on Gemini's wording (night system check, Nov 20).
// "we will post it now", "Chris will post it today" and "we are going ahead and posting it now" are the same dateless
// posting promise: the we/we'll branches above missed "now" and the creator as subject (test bank
// Any tense of our own posting with "immediately", "ASAP", "as we speak", "very soon", "in a few hours" or "as soon as he can"
// is the same dateless promise (capcut-chris-publish-asap-nov19 failed again at 19:30 UTC on Nov 21; bug hunter).
// capcut-chris-publish-asap-nov19 still failed at 18:46 and 19:56 UTC on Nov 20; bug hunter).
// "I am currently working on getting the ad code to you" is a progress promise about something only Harsh can give
// (test bank capcut-chris-cleared-to-post-nov16 failed at 04:17 UTC on Nov 24; bug hunter).
// "promptly" and "without delay" are "shortly" in other words (test bank capcut-chris-cleared-to-post-nov16 failed at 20:16 UTC
// on Nov 19 with a draft that said 'promptly'; bug hunter).
// "we are posting it today", "getting it posted right now" and "we can produce it within this week" are the same dateless
// promise in other words (test bank capcut-chris-publish-asap-nov19 and capcut-brad-answer-newest-nov19 kept failing after
// c2332e8, Nov 19; a timeline is Harsh's to give, rule 6; bug hunter).
// "we will post it today", "finishing touches" and "we're finalizing" are dateless promises too (test bank
// capcut-chris-publish-asap-nov19, Nov 19: Mia chased a posting we had promised for today; the answer is a time from Harsh).
// "immediately", "straight away" and "ASAP" after our own "we'll" are the same promise as "right away": the test bank's
// CapCut x Chris case (Nov 17) kept writing "we will publish it immediately", which slipped past the line above.
// Any fill-in left in square brackets counts, not only the six names above: the writer left "[adcode is]" in the
// CapCut x Chris reply (test bank capcut-chris-cleared-to-post-nov16, Nov 18) and the old list let it through, so an
// automatic send would have mailed it. A markdown link "[text](url)" is not a placeholder.
const PLACEHOLDER = /<\s*UNKNOWN\s*>|&lt;UNKNOWN&gt;|\[(?:name|brand|creator|date|link|amount)\]|\[[A-Za-z][A-Za-z _/'-]{1,40}\](?!\()|\{\{(?!invoice_link\}\})[^}]*\}\}/i;
export const hasPlaceholder = (body) => PLACEHOLDER.test(String(body || ''));
// A UID, account ID or code we give a brand must come from somewhere: the brand's email, the deal or Harsh's answer.
// The writer made one up for Dreamina x Chris (Nov 13: "Our Dreamina UID is 829104", a number nobody gave it, along with
// "currently filming" and "Nov 15 works for us"). sources = the text the draft was written from; without it nothing is checked.
const CODE_CLAIM = /\b(?:UID|user\s*ID|account\s*(?:ID|number)|ID|promo\s*code|discount\s*code|coupon(?:\s*code)?|ad\s*code|spark\s*(?:ad\s*)?code|code)\b\s*(?:is|:|=|-|of)?\s*["“'`]?([A-Za-z0-9][A-Za-z0-9_-]{3,})/gi;
export function inventedCodes(body, sources) {
  if (sources == null) return [];
  const src = String(sources).toLowerCase();
  const out = [];
  for (const m of String(body || '').matchAll(CODE_CLAIM)) {
    const tok = m[1];
    if (!/\d/.test(tok)) continue; // "the code is ready" is not a code
    if (!src.includes(tok.toLowerCase()) && !out.includes(tok)) out.push(tok);
  }
  return out;
}
// Lesson "Don't send 'ignore this' emails unless the error is critical" (Draft rejected, Nov 19) had no code guard: a
// correction asking the brand to ignore or disregard our last email draws attention to a slip they likely missed, so
// one is Harsh's decision and never sends on its own (bug hunter, Nov 20).
// Plurals and "a correction to our earlier email" too (bug hunter Nov 30, lesson "Never send emails walking back
// internal workflows unasked": "please ignore our last notes" passed because only the singular was known)
const IGNORE_LAST = /\b(please |kindly )?(ignore|disregard)\b[^.\n]{0,30}\b(my|our|the|that|this|those|these)\b[^.\n]{0,20}\b(last|previous|earlier|prior|above|other)?\s*(e-?mails?|messages?|notes?|repl(?:y|ies))\b|\b(?:small |quick |slight )?correction (?:to|on) (?:my|our) (?:last|previous|earlier|prior) (?:e-?mails?|messages?|notes?|repl(?:y|ies))\b/i;
// Rule 78 (HubSpot x Duncan, Nov 23): a draft built from Harsh's WhatsApp file told Piers "we're ready to sign it".
// Agreeing to sign a brand's contract or agreement is Harsh's decision, so such a draft is marked Needs you and never
// sends on its own (bug hunter, Nov 23).
const AGREE_SIGN = /\b(?:(?:we(?:'re| are)|i(?:'m| am)|(?:he|she|they)(?:'s| is| are)) (?:\w+ )?(?:happy|ready|glad|good|able|set|willing) to (?:go ahead and )?sign|(?:we|he|she|they|i)(?:'ll| will| can| shall) (?:go ahead and |happily )?sign)\b/i;
// Test bank dreamina-paypal-agreement-dec2 (Dec 4 01:40 UTC, after 67db393, which never touched the writer): Gemini wrote
// "We can review the payment agreement and sign it over" and AGREE_SIGN missed it because "sign" did not follow "can"
// directly. Our side promising to sign later in the same sentence ("we can review it and sign", "we'll look it over and
// then sign it") is the same promise (rule 78), so the draft waits for Harsh. "Who will sign on your side?" stays allowed.
const AGREE_SIGN_LATER = /\b(?:we|i|(?:chris|brad|lindsay|valeri|duncan|nicole|emtech|david)(?:'s)?)(?:'ll| will| can| could| would| shall| are able to| are happy to)\b[^.?!\n]{0,60}?\band (?:then |happily |gladly )?(?:get (?:it |them )?)?sign(?:ed)?\b|\bsign (?:it|them|the (?:agreement|contract)) (?:over|off)\b/i;
// Our side saying the contract is being signed or already signed right now is the same decision in another tense.
// Test bank luma-lindsay-contract-and-script-chase-dec7 (Dec 14 00:50 UTC, scored BROKEN after f9e68cb, an editor-loop
// commit that never touched the writer): Upendra asked for Lindsay's signed contract and Gemini wrote "Lindsay is signing
// the contract and we are working on the script", which neither AGREE_SIGN nor AGREE_SIGN_LATER caught (rule 6, rule 86).
// Only the in-progress tense: "has signed, attached" is how Harsh's own signed-agreement file goes back (rule 43).
export const AGREE_SIGN_NOW = /\b(?:we|i|he|she|they|(?:chris|brad|lindsay|valeri|duncan|nicole|emtech|david))(?:'s|'re| is| are| am|'m)\s+(?:now |currently |already |just )?(?:signing(?!\s+(?:off|up))|getting (?:it |them |the (?:agreement|contract) )?signed)\b/i;
// A price we quote a brand must come from somewhere too. Teamily x Lindsay, Nov 25 (night check): Evan asked how things
// were going, Lindsay's team had already offered $2,200, and the hourly reply check drafted "Our combined package ... is
// $7,000 in total", a number on no email, deal or WhatsApp answer. sources = the text the draft was written from;
// without it nothing is checked. Returns the amounts as written ("$7,000").
const AMOUNT = /(?:\$|\bUSD\s?|\bUS\$\s?)\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b)?|\b(\d[\d,]*(?:\.\d+)?)\s?(?:USD|dollars)\b/gi;
export function inventedAmounts(body, sources) {
  if (sources == null) return [];
  const src = String(sources).toLowerCase().replace(/(\d),(?=\d{3}\b)/g, '$1');
  const out = [];
  for (const m of String(body || '').matchAll(AMOUNT)) {
    let n = String(m[1] || m[3] || '').replace(/,/g, '').replace(/\.0+$/, '');
    if (!n || Number(n) === 0) continue;
    if (m[2]) n = String(Math.round(Number(n) * 1000));
    const k = Number(n) >= 1000 && Number(n) % 1000 === 0 ? `${Number(n) / 1000}k` : null;
    if (new RegExp(`(^|[^\\d.])${n.replace('.', '\\.')}(?![\\d])`).test(src) || (k && src.includes(k))) continue;
    const shown = m[0].trim();
    if (!out.includes(shown)) out.push(shown);
  }
  return out;
}
// "We have published the video as requested" while nothing says it is live: the writer took the brand's "please publish
// it" for a done thing (test bank capcut-chris-cleared-to-post-nov16 failed at 18:26 UTC on Nov 25 with "We have published
// the video as requested and we will share the live link here."; the post date is Harsh's call). A claim that the video is
// out counts only when the email or its sources carry the live post link, or the deal is at Posted or later. Pure.
const PUBLISHED_CLAIM = /\b(?:we(?:'ve| have)|i(?:'ve| have)|(?:chris|brad|lindsay|valeri|duncan|nicole|emtech|david)(?:'s| has))\s+(?:now\s+|just\s+|already\s+)?(?:published|posted|uploaded|gone live|put (?:it|the video) live)\b|\b(?:the (?:video|reel|post|content)|it)\s+(?:is now|is already|has (?:now |already )?been|went|has gone)\s+(?:live|published|posted|up)\b/i;
const LIVE_LINK = /https?:\/\/(?:www\.)?(?:instagram\.com\/(?:reel|reels|p|tv|share|stories\/[\w.]+)\/|tiktok\.com\/@|vm\.tiktok\.com\/|youtube\.com\/(?:shorts|watch)|youtu\.be\/|(?:x|twitter)\.com\/[^/\s]+\/status\/|linkedin\.com\/(?:posts|feed)\/)/i;
export function claimsUnprovenPost(body, sources = '') {
  const b = String(body || '');
  if (!b.split(/(?<=[.!?])\s+|\n+/).some((x) => PUBLISHED_CLAIM.test(x) && !/\?\s*$/.test(x))) return false;
  if (LIVE_LINK.test(b) || LIVE_LINK.test(String(sources || ''))) return false;
  return !/"stage"\s*:\s*"(?:Posted|Invoiced|Paid)"/i.test(String(sources || ''));
}
// Rule 86 (Manyfast x Duncan, Nov 26, afternoon check): Seungjoo asked whether the comment flow DMs the DUNCAN30 code and
// the hourly reply check answered "we have the comment DM automation set up", which nobody on our side had said. A reply
// that states a setup step is already done (set up, configured, uploaded, connected, access working) waits for Harsh to
// confirm it. What will be done ("we'll have the flow set up") and conditions ("once it is set up") are left alone. Pure.
const SETUP_DONE = new RegExp([
  String.raw`\b(?:we|i|chris|brad|lindsay|valeri|duncan|nicole|emtech|david)(?:'ve| have|'s| has)\s+(?:now |already |just |got |all |successfully )?(?:(?:the|a|an|your|our|his|her|their|this|that|it)\s+)?(?:[\w'-]+\s+){0,5}?(?:set ?up|configured|enabled|activated|uploaded|connected|installed|in place)\b`,
  // "Duncan posted them to his account and connected his Instagram through the link" (Upfluence x Duncan, Jan 1)
  String.raw`\b(?:we|i|chris|brad|lindsay|valeri|duncan|nicole|emtech|david)\s+(?:[\w'@.,-]+\s+){0,10}?connected\s+(?:his|her|their|our|the|my)\s+(?:instagram|tiktok|youtube|facebook|linkedin|account|profile)\b`,
  String.raw`\b(?:the|your|our|his|her|their|this|that|it|access|everything)\b(?:\s+[\w'-]+){0,5}?\s+(?:is|are|'s|has been|have been)\s+(?:now |already |all |fully |successfully )?(?:set ?up|configured|enabled|activated|uploaded|connected|installed|in place|up and running|working(?!\s+(?:on\s+(?!(?:our|your|their|both|my)\b)|to\b|with\b|for\b|through\b|towards?\b)))\b`,
  // A step the brand asked us to do, claimed as done: "we have updated the Trolley information", "we've filled out the
  // Vendor Form" (ChatGPT x Duncan, Nov 26: the auto-sent chase told Delton the Trolley details were updated while our
  // last email said Duncan still had to do it). Only forms, details and onboarding steps, never "we updated the caption".
  // "re-" counts too: "We've resubmitted the Vendor Form for The Build Room Inc." (ChatGPT x Duncan, Dec 11 19:05 UTC:
  // the auto-sent chase told Delton the form was resubmitted and the Trolley email confirmed, though our side never said
  // so after his Dec 9 ask; morning check Dec 12)
  String.raw`\b(?:we|i|chris|brad|lindsay|valeri|duncan|nicole|emtech|david)(?:'ve| have|'s| has)\s+(?:now |already |just |also |successfully )?(?:re-?)?(?:updated|filled (?:out|in)|completed|submitted|finished|added)\s+(?:(?:the|a|an|your|our|his|her|their|all)\s+)?(?:[\w'-]+\s+){0,3}?(?:forms?|information|info|details|set ?-?up|profile|paperwork|registration|onboarding|w-?9|w-?8(?:-?ben)?)\b`,
  String.raw`\b(?:forms?|information|info|details|set ?-?up|profile|paperwork|registration|onboarding)\s+(?:is|are|has been|have been)\s+(?:now |already |all |fully |successfully )?(?:updated|filled (?:out|in)|completed|submitted)\b`,
  // Changes to a post that is already live, claimed as done: the pinned comment, the brand tag, the post's title
  // (Riverside x Duncan, Dec 15: Jackie asked on Dec 13 for a new Short title, a pinned comment with the link and code
  // and a tag; the payment chase told her "the title now reads ... we've added a pinned comment ... we've also tagged
  // Riverside" while the deal still said waiting on us; morning check Dec 16, lesson seen 3 times)
  String.raw`\b(?:we|i|chris|brad|lindsay|valeri|duncan|nicole|emtech|david)(?:'ve| have|'s| has)\s+(?:now |already |just |also |successfully )?(?:added|pinned|posted|left)\s+(?:a |the |your )?(?:[\w'-]+\s+){0,2}?pinned comment\b`,
  String.raw`\b(?:we|i|chris|brad|lindsay|valeri|duncan|nicole|emtech|david)(?:'ve| have|'s| has)\s+(?:now |already |just |also |successfully )?tagged\b`,
  String.raw`\b(?:we|i|chris|brad|lindsay|valeri|duncan|nicole|emtech|david)(?:'ve| have|'s| has)\s+(?:now |already |just |also |successfully )?(?:changed|updated|edited|renamed)\s+(?:the |its |your )?(?:video'?s? |youtube |short'?s? |post'?s? |reel'?s? )?title\b`,
  String.raw`\b(?:the|its)\s+(?:video'?s? |youtube |short'?s? |post'?s? |reel'?s? )?title\s+now\s+(?:reads|says)\b`,
  // An invoice claimed as re-issued for the brand's new details: "We've updated the invoice for GLOBEINFLU ... and sent
  // it over to Hyman" (CapCut x Brad, Dec 25 10:33 UTC: the hourly reply check wrote it though Brad invoices by hand and
  // nobody had re-issued his Dec 23 PayPal invoice; second reader held it, night check rejected it; rules 86 and 125,
  // lesson seen 4 times). Only a re-issue claim; "here is the updated invoice" with the file attached is not matched.
  String.raw`\b(?:we|i|chris|brad|lindsay|valeri|duncan|nicole|emtech|david)(?:'ve| have|'s| has)\s+(?:now |already |just |also |successfully )?(?:updated|re-?issued|re-?generated|corrected|revised|amended|re-?sent)\s+(?:(?:the|a|an|your|our|his|her|their)\s+)?(?:[\w'-]+\s+){0,2}?invoices?\b`,
  String.raw`\binvoices?\s+(?:is|are|has been|have been|was|were)\s+(?:now |already |just |also |successfully )?(?:updated|re-?issued|re-?generated|corrected|revised|amended|re-?sent)\b`,
  // Money claimed as arrived: "We've checked our Wise account and confirm that the payment has landed safely" (Luma AI x
  // Lindsay, Dec 29 04:32 UTC: Upendra sent a screenshot and asked us to check; nobody on our side had looked, and only
  // Harsh can; afternoon check, rules 86 and 97, lesson seen 5 times)
  String.raw`\b(?:we|i)(?:'ve| have)\s+(?:now |already |just |also )?checked\s+(?:our|the|my)\s+(?:wise|bank|paypal|stripe|payoneer)?\s*(?:account|balance|inbox|dashboard)\b`,
  String.raw`\b(?:the |your |this )?(?:payment|transfer|money|funds)\s+(?:has|have)\s+(?:now |already |just |safely |successfully )*(?:landed|arrived|come through|cleared|been received|reached us)\b`,
  String.raw`\b(?:we|i)(?:'ve| have)\s+(?:now |already |just |also |safely |successfully )*received\s+(?:the |your |this )?(?:payment|transfer|funds|money)\b`,
].join('|'), 'i');
const SETUP_IF = /\b(?:once|when|if|after|as soon as|until|before|whether|so that|to make sure|confirm(?:ing)?|check(?:ing)?)\b[^,;:]{0,60}$/i;
export function claimsSetupDone(body) {
  return String(body || '').split(/(?<=[.!?])\s+|\n+/).some((x) => {
    // A question asks, it doesn't claim; but a claim stapled to the question ("We have updated the Trolley information,
    // so when can we expect the payment?") still counts, so only the part before the question is read
    if (/\?\s*$/.test(x)) { const lead = x.match(/^([^?]*?)(?:,\s*(?:so|and)|;)\s+\w[^]*\?\s*$/i); if (!lead) return false; x = lead[1]; }
    const m = x.match(SETUP_DONE);
    if (!m) return false;
    return !SETUP_IF.test(x.slice(0, m.index + m[0].length));
  });
}
// A payment chase goes out no matter what (rule 80), so instead of holding it for a done-claim nobody made, the claim
// comes out and the payment question stays: "We have updated the Trolley information, so when can we expect the
// payment...?" becomes "When can we expect the payment...?", and a sentence that is only the claim is dropped. Pure.
export function dropDoneClaims(body) {
  return String(body || '').split('\n').map((line) => {
    const parts = line.split(/(?<=[.!?])\s+/);
    const kept = parts.map((x) => {
      if (!claimsSetupDone(x)) return x;
      const m = x.match(/^[^?]*?(?:,\s*(?:so|and)|;)\s+(\w[^]*\?)\s*$/i);
      if (m && !claimsSetupDone(m[1])) return m[1].charAt(0).toUpperCase() + m[1].slice(1);
      return null;
    }).filter((x) => x !== null);
    return kept.length || !parts.join('').trim() ? kept.join(' ') : null;
  }).filter((x) => x !== null).join('\n').replace(/\n{3,}/g, '\n\n');
}
// Rule 126 (ChatGPT x Duncan, Dec 25): a payment chase auto-sent to Delton at 19:05 UTC on Christmas Day asked about
// the payment "now that the holidays have passed". A timing fact in an email has to be true on the brand's calendar
// (New York time, rule 105) on the day it leaves. Chases go out no matter what (rule 80), so like dropDoneClaims the
// false clause comes out and the ask stays. PM LESSONS "A chase never states a timing fact that isn't true on the day
// it sends" had no code guard. Bug hunter Dec 26. Pure.
const PAST_WORDS = String.raw`(?:(?:is|are|has|have)\s+(?:now\s+|finally\s+|officially\s+)?(?:passed|over|behind us|done|wrapped up|ended|finished|come and gone)|(?:now\s+)?behind us)`;
const HOLIDAY_PAST = new RegExp(String.raw`\b(?:now that|since|with|as)\s+(?:the\s+|our\s+)?(?:christmas\s+|xmas\s+|festive\s+|winter\s+|new\s+year(?:'s)?\s+)?(?:holidays?|holiday season|holiday break|festive season|festivities|break|christmas|xmas)\s+${PAST_WORDS}|\bholidays?\s+(?:is|are)\s+(?:now\s+)?behind you\b`, 'i');
const NEW_YEAR_IN = /\b(?:now that|since|with|as)\s+(?:the\s+)?new year\s+(?:has\s+)?(?:started|begun|kicked off|arrived|is here|is underway|is now underway)\b/i;
const THANKSGIVING_PAST = new RegExp(String.raw`\b(?:now that|since|with|as)\s+(?:the\s+)?thanksgiving(?:\s+(?:break|weekend|holiday))?\s+${PAST_WORDS}`, 'i');
const WEEK_PAST = /\b(?:now that|since)\s+the\s+week\s+(?:is|has)\s+(?:now\s+)?(?:over|ended|wrapped up|done|finished)\b/i;
function nyClock(now) {
  const f = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23', weekday: 'short' }).formatToParts(now).map((p) => [p.type, p.value]));
  return { y: +f.year, m: +f.month, d: +f.day, h: +f.hour, wd: f.weekday };
}
export function falseTimingClaim(text, now = new Date()) {
  const t = String(text || '').replace(/[\u2018\u2019]/g, "'");
  const c = nyClock(now);
  const holidayStretch = (c.m === 12 && c.d >= 15) || (c.m === 1 && c.d === 1);
  let m = t.match(HOLIDAY_PAST);
  if (m && holidayStretch) return m[0];
  m = t.match(NEW_YEAR_IN);
  if (m && c.m === 12) return m[0];
  m = t.match(THANKSGIVING_PAST);
  if (m) {
    const first = new Date(Date.UTC(c.y, 10, 1)).getUTCDay();
    const thanksgiving = 1 + ((4 - first + 7) % 7) + 21;
    if (c.m < 11 || (c.m === 11 && c.d <= thanksgiving)) return m[0];
  }
  m = t.match(WEEK_PAST);
  if (m && !((c.wd === 'Fri' && c.h >= 12) || c.wd === 'Sat' || c.wd === 'Sun')) return m[0];
  return null;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Does a payment reminder actually ask for the payment? A question, or a plain request ("we'd appreciate a confirmed
// timeline", "please let us know"). Pure.
export function asksSomething(body) {
  const t = String(body || '').replace(/<br\s*\/?>/gi, '\n');
  return /\?/.test(t) || /\b(?:let us know|let me know|please\s+(?:share|confirm|send|advise|update|provide|process|check|push|try|arrange|release)|(?:would|'d)\s+(?:really\s+|greatly\s+)?(?:appreciate|love|like)|keep us (?:posted|updated)|look(?:ing)? forward to|(?:check(?:ing)?\s+in|follow(?:ing)?\s+up)\s+(?:once more\s+|again\s+)?(?:on|about|to))\b/i.test(t.replace(/[\u2018\u2019]/g, "'"));
}
// The sentence filters may take a wrong claim out of a payment reminder, never its question. When cleaning removed the
// only ask, one plain ask goes back in before the sign-off (ChatGPT x Duncan, Dec 31). Pure.
export function keepPaymentAsk(before, after, deal = {}) {
  if (!asksSomething(before) || asksSomething(after)) return after;
  const n = Number(String(deal?.invoiceAmount ?? '').replace(/[^\d.]/g, ''));
  const amount = n > 0 ? `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ` : '';
  const inv = String(deal?.invoiceNumber || '').trim();
  const ask = `Could you please let us know when we can expect the ${amount}payment${inv ? ` for ${inv}` : ''}?`;
  const all = String(after || '').replace(/<br\s*\/?>/gi, '\n').split('\n');
  const sign = all.findIndex((l, i) => i > 0 && /^\s*(?:best|thanks|thank you|regards|best regards|kind regards|cheers|warmly)\s*[,!.]?\s*$/i.test(l));
  if (sign < 0) return `${all.join('\n').trimEnd()}\n\n${ask}`;
  return [all.slice(0, sign).join('\n').trimEnd(), ask, all.slice(sign).join('\n')].filter(Boolean).join('\n\n');
}
export function dropFalseTiming(body, now = new Date()) {
  const src = String(body || '');
  if (!falseTimingClaim(src.replace(/<br\s*\/?>/gi, '\n'), now)) return src;
  return src.split('\n').map((line) => {
    if (!falseTimingClaim(line, now)) return line;
    const parts = line.split(/(?<=[.!?])\s+/);
    const kept = parts.map((x) => {
      if (!falseTimingClaim(x, now)) return x;
      const lead = x.match(/^(\s*)((?:now that|since|with|as)\b[^,]{0,90}),\s+(\S[^]*)$/i);
      if (lead && falseTimingClaim(lead[2], now) && !falseTimingClaim(lead[3], now)) return lead[1] + cap(lead[3]);
      const tail = x.match(/^(.*?\S),\s+((?:now that|since|with|as)\b[^,?.!]{0,90})([?.!]?)\s*$/i);
      if (tail && falseTimingClaim(tail[2], now) && !falseTimingClaim(tail[1], now)) return tail[1] + (tail[3] || '.');
      // The same clause with no comma before it: "when we can expect it to hit our account now that the holidays have
      // passed?" lost its whole question, so Delton got only "Thanks for checking on that with the AP team." (ChatGPT x
      // Duncan, Dec 31, Harsh). Only the clause comes out; the rest of the sentence stays.
      const claim = falseTimingClaim(x, now);
      const at = claim ? x.replace(/[\u2018\u2019]/g, "'").indexOf(claim) : -1;
      if (at > 0 && /^(?:now that|since|with|as)\b/i.test(claim)) {
        const left = x.slice(0, at).replace(/[\s,;]+$/, '');
        const right = x.slice(at + claim.length).replace(/^\s+and\b[^,?.!]*/i, '').replace(/^\s*,/, '');
        const cut = `${left}${right}`;
        if (left.split(/\s+/).length >= 3 && !falseTimingClaim(cut, now)) return cut;
      }
      return null;
    }).filter((x) => x !== null);
    return kept.length || !parts.join('').trim() ? kept.join(' ') : null;
  }).filter((x) => x !== null).join('\n').replace(/\n{3,}/g, '\n\n');
}
// Rule 28 (KooKo AI x Valeri, Dec 26): a Dec 24 reply saying Valeri "will repost the video on Friday" was still waiting
// in Approvals after that Friday had passed. A waiting draft whose own promise names a weekday that is now behind us
// (New York time) is stale, so sendGuard stops it and the next email is written from where things stand. Bug hunter
// Dec 26 (PM LESSONS "A waiting draft dies once the brand has moved past it" had a guard only for newer brand emails). Pure.
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const OUR_PROMISE_DAY = /\b(?!you\b|your\b|it\b|payment\b|invoice\b)(?:we|i|he|she|they|[a-z]+)(?:'ll|\s+will|\s+(?:plans?|aims?|hopes?|is going|are going|intends?)\s+to|\s+can|\s+should)\b[^.?!\n]{0,90}?\b((?:on|by|this(?:\s+coming)?|coming|next|until)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/i;
const nyDate = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
export function namedDayPassed(body, writtenAt, now = new Date()) {
  const t0 = Date.parse(writtenAt || '');
  if (!Number.isFinite(t0)) return null;
  for (const s of String(body || '').replace(/<br\s*\/?>/gi, '\n').replace(/[\u2018\u2019]/g, "'").split(/(?<=[.!?])\s+|\n+/)) {
    if (/\?\s*$/.test(s)) continue;
    const m = s.match(OUR_PROMISE_DAY);
    if (!m || /\b(?:you|your)\b[^.?!\n]{0,20}$/i.test(s.slice(0, m.index + 1))) continue;
    const startDay = nyDate(t0);
    const start = new Date(startDay + 'T12:00:00Z');
    const want = WEEKDAYS.indexOf(m[2].toLowerCase());
    let add = (want - start.getUTCDay() + 7) % 7;
    // "next Tuesday" said on a Thursday is read as the coming Tuesday (the earliest it could mean); said on a Tuesday, a week on
    if (add === 0 && /^next\b/i.test(m[1])) add = 7;
    const day = new Date(start.getTime() + add * 864e5).toISOString().slice(0, 10);
    if (nyDate(now) > day) return { phrase: m[1], day };
  }
  return null;
}
// Bug hunter Nov 28: a date the brand asks us to confirm is Harsh's call (rules 6, 44, 61). Emergent x Chris, Nov 28:
// Karan asked whether the December 8 go-live works, the info ask to Harsh failed (WhatsApp template), and the revised
// script that auto-sent at 11:45 UTC opened "Thanks for the update, and December 8 works for us", answering for Harsh.
// A draft that agrees to a date in our own words ("Dec 8 works for us", "the 8th is fine", "we confirm December 8")
// is held as Needs you and never sends on its own. Harsh's fixed templates are left alone. Pure.
const MONTH = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`;
const A_DATE = String.raw`(?:${MONTH}\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?${MONTH}|the\s+\d{1,2}(?:st|nd|rd|th)|(?:mon|tues|wednes|thurs|fri|satur|sun)day|\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?)`;
const DATE_AGREE = new RegExp([
  String.raw`\b${A_DATE}(?:,?\s+\d{4})?\s+(?:works|would work|will work|is (?:fine|good|great|perfect|ok(?:ay)?|confirmed)|sounds (?:good|great|perfect))\b`,
  String.raw`\b(?:we|i|chris|brad|lindsay|valeri|duncan|nicole|emtech|david)(?:'re| are| is|'s)?\s+(?:can |will |'ll )?(?:confirm(?:ed|ing)?|agree(?:d)? (?:to|on)|accept(?:ed)?|good with|fine with|happy with|ok(?:ay)? with|set for|locked in for|available on)\s+(?:the\s+)?(?:go-?live (?:date )?(?:of |on )?)?${A_DATE}`,
  String.raw`\bworks for (?:us|chris|brad|lindsay|valeri|duncan|nicole|emtech|david|him|her|them)\b[^.\n?]{0,40}\b${A_DATE}`,
].join('|'), 'i');
// A draft that says yes to a payment method the brand asked about ("Yes, we accept PayPal", "a wire transfer works for us")
// answers a money question only Harsh can answer. Bug hunter Dec 6: test bank dreamina-paypal-agreement-dec2 was BROKEN
// at 21:16 UTC Dec 5 with "Yes, we accept PayPal" (and only passed at 21:40 because the checker let the same line through),
// and nothing in checkDraft knew the shape. Questions ("do you also accept PayPal?") are left alone. Pure.
const PAY_METHODS = '(?:paypal|wise|payoneer|venmo|zelle|crypto(?:currency)?|usdt|usdc|bank transfers?|wire transfers?|wires?|ach(?: transfers?)?|swift(?: transfers?)?)';
const PAY_METHOD_YES = new RegExp(`\\b(?:we|i|chris|brad|lindsay|valeri|duncan|nicole|emtech|david)(?:'re| are|'m| am)?\\s+(?:can\\s+|do\\s+|also\\s+|happily\\s+|definitely\\s+|gladly\\s+|able to\\s+|happy to\\s+)*(?:accept|receive|support|work with|use|prefer|only take)\\b[^.?!\\n]{0,40}\\b${PAY_METHODS}\\b|\\b${PAY_METHODS}\\b[^.?!\\n]{0,30}\\b(?:works|would work|is fine|is ok(?:ay)?|is perfect|is great|is no problem|is acceptable|suits us|is good)\\b|\\b(?:we|i)(?:'re| are|'m| am)\\s+(?:happy|fine|ok(?:ay)?|good)\\s+(?:to be paid|to receive (?:the )?payment|to get paid|with)\\b[^.?!\\n]{0,30}\\b${PAY_METHODS}\\b`, 'i');
export function acceptsPaymentMethod(body) {
  return String(body || '').split(/(?<=[.!?])\s+|\n+/).some((x) => !/\?\s*$/.test(x) && PAY_METHOD_YES.test(x));
}
// Bug hunter, Dec 22 (rule 115, Dreamina x Chris): Jenny wrote "we can only process payments via PayPal or Wise, would
// PayPal work?" and the invoice draft declined PayPal for Chris and gave bank details for a transfer she said she can't
// make. Only the second reader caught it; the lesson had no guard. A brand that names the only ways it can pay gets
// Harsh's choice among them. limitedPayMethods(text) -> the methods named in the brand's NEWEST message ([] if none). Pure.
const PAY_NAMES = { paypal: /paypal/i, wise: /\bwise\b|transferwise/i, payoneer: /payoneer/i, bank: /\bbank\b|\bwire\b|\bach\b|\bswift\b|\biban\b/i, stripe: /stripe/i, card: /\b(?:credit|debit)\s+card\b/i, crypto: /crypto|usdt|usdc/i };
const ONLY_PAY = /\b(?:can|could|are able to|able to)\s+only\s+(?:process|make|send|issue|do|pay|handle)[^.?!\n]{0,40}|\bonly\s+(?:able|possible)\s+to\s+(?:pay|process|send)[^.?!\n]{0,40}|\b(?:can|could)\s*(?:not|n't)\s+(?:pay|process|send|do)\s+(?:by|via|through)?\s*(?:bank|wire)[^.?!\n]{0,40}|\bonly\s+(?:support|accept|use|offer)s?\s+[^.?!\n]{0,40}|\bpayments?\s+(?:are|is)\s+only\s+(?:possible|made|processed|available)[^.?!\n]{0,40}/i;
export function limitedPayMethods(text = '') {
  const t = String(text || '').replace(/^From:[^\n]*\n+/i, '');
  const head = t.search(QUOTE_HEAD);
  const newest = head >= 0 ? t.slice(0, head) : t;
  const hit = newest.split(/(?<=[.!?])\s+|\n+/).find((x) => ONLY_PAY.test(x) && Object.entries(PAY_NAMES).some(([k, re]) => k !== 'bank' && re.test(x)));
  if (!hit) return [];
  return Object.entries(PAY_NAMES).filter(([k, re]) => re.test(hit) && !(k === 'bank' && /\b(?:can|could)\s*(?:not|n't)\b/i.test(hit))).map(([k]) => k);
}
const BANK_DETAILS = /\b(?:routing|account|acct|sort\s+code|iban|swift|bic|aba)\b[^\n]{0,20}?(?:number|no\.?|code|#)?\s*[:\-]\s*[A-Z0-9]|\bbank\s+(?:transfer|details|account)\b/i;
const DECLINES_METHOD = /\b(?:does(?:\s*not|n't)|do(?:\s*not|n't)|can(?:not|'t)|is\s+(?:not|unable)\s+(?:able\s+)?to|unable\s+to)\s+(?:take|accept|use|receive|work\s+with|support)\s+(?:payments?\s+(?:via|through|by)\s+)?(?:paypal|wise|payoneer|stripe|crypto)/i;
// What a draft does wrong against those methods: gives bank details the brand can't use, or declines a method for us. Pure.
export function ignoresPayLimit(body = '', brandText = '') {
  const allowed = limitedPayMethods(brandText);
  if (!allowed.length) return '';
  const b = String(body || '').replace(/<br\s*\/?>/gi, '\n');
  if (DECLINES_METHOD.test(b)) return `it turns down a payment method for us after the brand said it can only pay by ${allowed.join(' or ')}`;
  if (!allowed.includes('bank') && BANK_DETAILS.test(b)) return `it gives bank transfer details though the brand said it can only pay by ${allowed.join(' or ')}`;
  return '';
}
// Bug hunter Dec 9 (test bank dreamina-chris-company-account-unasked-dec3, BROKEN 21:44 UTC Dec 8): "The payment will be
// received through a company account" answered Jenny's company-or-individual question with an account type nobody on our
// side gave. Which account the creator is paid into is Harsh's answer, like the payment method (rule 6). Questions and
// the brand's own account ("your company account") are left alone. Pure.
const ACCOUNT_TYPE = /\b(?:company|individual|personal|business|corporate)\s+(?:bank\s+)?account\b/i;
export function claimsAccountType(body) {
  return String(body || '').split(/(?<=[.!?])\s+|\n+/).some((x) => !/\?\s*$/.test(x) && ACCOUNT_TYPE.test(x)
    && !/\b(?:your|their|the brand'?s)\s+(?:own\s+)?(?:company|individual|personal|business|corporate)\s+(?:bank\s+)?account\b/i.test(x)
    && /\b(?:we|our|i|payment|paid|pay|received?|receiving|transfer|funds|money|invoice)\b/i.test(x));
}
// System check Dec 9 morning (test bank capcut-lindsay-names-harsh-dec1, regression after f607340): "I have passed your
// request regarding the affiliate automation, the Ad Code ... to our team for review." told Sophie we handed her asks
// to someone else instead of answering them (rule 6/90: what only Harsh has goes to him on WhatsApp). FILLER's
// passed-to-team branch only matched when the object sat within 30 characters of "our team" and a verb like "to
// confirm" followed. A brand's notes, feedback or changes passed to the EDITOR stay allowed (video_changes_ack, rule 5). Pure.
const PASSED_TO_TEAM = /\b(?:i|we)(?:'ve| have)?\s+(?:just\s+|already\s+)?(?:passed|forwarded|shared|relayed|sent|handed)\s+(?:on\s+|over\s+)?(?:your|this|these|the|her|his|their)\s+(?:request|requests|question|questions|query|queries|ask|asks|message|email)\b[^.\n?]{0,240}?\b(?:to|with|on to|over to)\s+(?:the|our)\s+(?:\w+\s+)?team\b/i;
export function passesToTeam(body) {
  return String(body || '').replace(/<br\s*\/?>/gi, '\n').split(/(?<=[.!?])\s+|\n+/).some((x) => !/\?\s*$/.test(x) && PASSED_TO_TEAM.test(x));
}
// Bug hunter Dec 15 (test bank dreamina-chris-invoice-requirements-dec14, BROKEN 03:46 and 06:56 UTC): Jenny listed what
// the reissued invoice must show and gave ViralVibe's own Wise details; the writer answered with "our full payee
// information and Wise transfer details for Wise US Inc, SWIFT CMFGUS33, Account Name ViralVibe LLC", the brand's account
// handed back as ours. Bank details a brand gives are its own, never ours (PM LESSONS Dec 14). Returns the brand's bank
// identifiers (SWIFT/BIC, IBAN, account or routing number, account holder name) that the draft repeats. Naming the brand
// as Bill To stays allowed: an account name only counts when the draft puts it after "account name/holder/beneficiary". Pure.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function echoesBrandBank(body, source) {
  const src = String(source || '');
  const out = String(body || '');
  if (!src || !out) return [];
  const hits = [];
  const codes = [
    ...[...src.matchAll(/\b(?:swift|bic)(?:\s*(?:\/\s*bic|code))?\s*[:#-]?\s*([A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)\b/gi)].map((m) => m[1]),
    ...[...src.matchAll(/\biban\s*[:#-]?\s*([A-Z]{2}\d{2}(?:\s?[A-Z0-9]{2,4}){3,8})/gi)].map((m) => m[1]),
    ...[...src.matchAll(/\b(?:account|acct|routing|aba|sort code)\s*(?:number|no\.?|#)?\s*[:#-]?\s*(\d[\d -]{4,}\d)/gi)].map((m) => m[1]),
  ];
  const flat = out.replace(/[\s-]/g, '').toUpperCase();
  for (const c of codes) { const k = c.replace(/[\s-]/g, '').toUpperCase(); if (k.length >= 6 && flat.includes(k) && !hits.includes(c)) hits.push(c); }
  for (const m of src.matchAll(/\b(?:[Aa]ccount\s+(?:[Hh]older(?:\s+[Nn]ame)?|[Nn]ame)|[Bb]eneficiary(?:\s+[Nn]ame)?)\s*[:-]?\s*([A-Z][\w&'.-]*(?:\s+[A-Z&][\w&'.-]*){0,5})/g)) {
    const name = m[1].replace(/[.,]+$/, '').trim();
    if (name.length < 3) continue;
    if (new RegExp(`\\b(?:account\\s+(?:holder(?:\\s+name)?|name)|beneficiary(?:\\s+name)?)\\s*[:-]?\\s*${esc(name)}`, 'i').test(out) && !hits.includes(name)) hits.push(name);
  }
  return hits;
}
// Bug hunter Dec 23 (test bank runway-chris-new-thread-approval-dec22, 03:46 and 06:56 UTC): Natalie asked for the
// Video 2 draft "by EOD on 23rd December" and the writer answered "You can expect to receive the video draft by EOD
// today, 23rd December", a delivery time nobody on our side gave. FILLER knew "we'll send it today" but not "you can
// expect ... by EOD", so checkDraft let it through. A delivery deadline is Harsh's to confirm (rules 4, 6, 91). Pure.
const DELIVERY_ETA = /\b(?:you(?:\s+(?:can|could|should|will)|'ll)\s+(?:expect|receive|have|get|see)|you\s+can\s+look\s+forward\s+to|(?:we|i)(?:'ll|\s+will|\s+can|\s+should|\s+plan\s+to|\s+aim\s+to|\s+expect\s+to)\s+(?:have|send|share|deliver|get))\b[^.\n?]{0,80}?\b(?:by\s+(?:the\s+)?(?:eod|cob|end\s+of\s+(?:the\s+)?day|close\s+of\s+business|tonight|today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:eod|end\s+of\s+day)\s+(?:today|tomorrow|on))\b/i;
export function promisesDelivery(body) {
  return String(body || '').replace(/<br\s*\/?>/gi, '\n').replace(/[\u2018\u2019]/g, "'").split(/(?<=[.!?])\s+|\n+/).some((x) => !/\?\s*$/.test(x) && DELIVERY_ETA.test(x));
}
// Rule 76 (Joylo x Chris, Nov 23): a follow-up offered Joylo "or if you prefer to cancel the project, just let us know".
// Ending a deal is Harsh's call, so no email we write offers the brand a way out. The word-for-word half of rule 76 is
// repeatguard.js (0445be5a); this half had no code guard (PM LESSONS "Each follow-up is worded fresh"). Pure. Bug hunter Dec 25.
const WAY_OUT = /\b(?:if|should|in case)\b[^.?!\n]{0,60}\b(?:prefer|want|wish|decide|would like|'d like|rather)\b[^.?!\n]{0,40}\b(?:to\s+)?(?:cancel|call (?:it|this|things) off|end (?:the|this|our) (?:project|collab\w*|partnership|campaign|deal)|step back|walk away|pull out|withdraw|not (?:to )?(?:move|go|proceed) (?:forward|ahead)|pass on (?:this|it|the))|\b(?:happy|okay|ok|fine|understand(?:able)?)\b[^.?!\n]{0,40}\bif you(?:'d| would)? (?:rather|prefer to|want to|decide to) (?:cancel|not (?:move|go|proceed)|pass|step back|walk away)/i;
export function offersWayOut(body) {
  return String(body || '').replace(/<br\s*\/?>/gi, '\n').replace(/[\u2018\u2019]/g, "'").split(/(?<=[.!?])\s+|\n+/).some((x) => WAY_OUT.test(x));
}
// Rule 135 (Luma AI x Lindsay BD-106, Dec 31): Upendra pitched NJ Agency's Creator Referral Program and the hourly reply
// check drafted "we're fully focused on our current content projects, so we'll pass". Joining or passing on a new offer
// (a referral, affiliate or ambassador program, a rev-share, a retainer) is Harsh's call, and the lesson had no code
// guard. The offer is named in the draft or in the brand's email; the draft says yes or no to it. Pure. Bug hunter Dec 31.
const NEW_OFFER = /\b(?:referral|affiliate|ambassador|partner|creator|rev(?:enue)?[- ]share|loyalty|reseller)\s+program(?:me)?s?\b|\bretainer\b|\brev(?:enue)?[- ]share\b|\baffiliate\s+(?:offer|deal|partnership|commission)\b/i;
const OFFER_DECLINE = /\b(?:we|i)(?:'ll|\s+will|'d|\s+would|\s+have\s+to|\s+must|'re\s+going\s+to|\s+are\s+going\s+to)\s+(?:have\s+to\s+)?(?:respectfully\s+|politely\s+|kindly\s+)?(?:pass|decline|sit\s+this\s+one\s+out)\b(?!(?:\s+\w+){0,3}\s+(?:to|along)\b)|\bnot\s+(?:a\s+)?(?:good\s+|great\s+|right\s+)?fit\b|\bnot\s+interested\b|\bnot\s+(?:able|looking|in\s+a\s+position)\s+to\s+(?:join|take\s+part|participate|sign\s+up)\b/i;
const OFFER_ACCEPT = /\b(?:we'?d|we\s+would|we'?re|we\s+are|lindsay|chris|duncan|valeri|brad|david|nicole|she|he|they)(?:'s|\s+is|\s+are|\s+would|'d)?\s+(?:be\s+)?(?:love|happy|glad|excited|keen|thrilled|delighted)\s+to\s+(?:join|sign\s+up|take\s+part|participate|be\s+part|come\s+on\s+board|enrol)|\bcount\s+(?:us|me|her|him|them)\s+in\b/i;
export function judgesNewOffer(body, brandText = '') {
  const text = String(body || '').replace(/<br\s*\/?>/gi, '\n').replace(/[\u2018\u2019]/g, "'");
  if (!NEW_OFFER.test(text) && !NEW_OFFER.test(String(brandText || ''))) return false;
  return text.split(/(?<=[.!?])\s+|\n+/).some((x) => !/\?\s*$/.test(x) && (OFFER_DECLINE.test(x) || OFFER_ACCEPT.test(x)));
}
export function agreesToDate(body) {
  return String(body || '').split(/(?<=[.!?])\s+|\n+/).some((x) => !/\?\s*$/.test(x) && DATE_AGREE.test(x));
}
// System check Nov 30 (Atoms x Lindsay): createDraft only checked prices on Replies, so the auto-sending Script email
// offered May a Skool post "priced at $2,500 on top of the video", a figure from the rejected Teamily x Lindsay reply
// that is on no Atoms email, deal field or WhatsApp answer (the second reader held it; Harsh sent $3,000 instead).
// The emails that send themselves (Script, Follow-up, Tool access, Draft video) now have their $ amounts checked
// against this deal and the draft's context too. Invoices and chases carry Stripe amounts and are left alone. Pure.
const SELF_SENDING = /^(?:Script|Follow-up|Tool access|Draft video)$/;
export function selfSendPriceSources({ kind, context, deal, leadId }) {
  if (leadId || !deal || !SELF_SENDING.test(String(kind || ''))) return undefined;
  return [context || '', JSON.stringify(deal)].join('\n');
}
// A reply that promises work nobody on our side agreed to make: "we'll review both documents and send you a corrected
// invoice", "we're preparing the demo now and will share it". The night check's 9fd76e9 (Dec 1) taught only the hourly
// reply check's promiseOnly these shapes; bug hunter Dec 2: the test bank's capcut-chris-corrected-invoice-promise-dec1
// stayed "not fixed yet" at 21:16 and 21:40 UTC because checkDraft, which guards every other path, did not know them.
// Questions ("should we send a revised invoice?") are left alone. Pure.
const PROMISE_WORK = [
  // Bug hunter Dec 11: the 03:46 UTC test bank got "Our team is reviewing the invoice and contract details to ensure
  // everything matches, and we will send over the updated version" past this shape, which only knew a "we are" subject
  // (capcut-chris-corrected-invoice-promise-dec1, rules 4, 86)
  /\b(we('| a)re|(our|the) team('s| is)) (now |currently |already )?(preparing|putting together|pulling together|getting|working on|reviewing|updating|correcting|fixing|finali[sz]ing)\b[^.\n?]{0,100}\b(and|then) (we )?(will|'ll) (send|share|get|provide|follow up)\b/i,
  /\bwe('ll| will) (review|go through|look over|update|correct|fix|revise|prepare|put together|reissue|re-issue)\b[^.\n?]{0,100}\b(and|then) (we )?(will |'ll )?(send|share|get back|provide|follow up)\b/i,
  /\bwe('ll| will) send (you )?(a |the |an )?(corrected|revised|updated|new|amended) (invoice|w-?9|w-?8|contract|agreement)\b/i,
  // Bug hunter Dec 2: the 04:17 UTC test bank run still got past these with "We will update the contract and invoice
  // details so that everything matches" (no 'and send') and "we will check the automation ... and send the OneLink",
  // "we are working on completing the W-9 form and preparing the invoice" (CapCut x Chris / Lindsay, rules 4, 6, 90)
  /\bwe('ll| will) (also )?(update|correct|fix|revise|amend|adjust|redo|reissue|re-issue|align|change)\b[^.\n?]{0,60}\b(invoices?|contracts?|agreements?|w-?9|w-?8|documents?|billing details)\b/i,
  /\bwe('ll| will) (also )?(check|look into|verify|test|investigate)\b[^.\n?]{0,100}\b(and|then) (we )?(will |'ll )?(send|share|get back|provide|follow up)\b/i,
  /\bwe('| a)re (now |currently |already |still )?(working on|preparing|putting together|completing|filling (out|in)|getting)\b[^.\n?]{0,60}\b(invoices?|contracts?|agreements?|w-?9|w-?8|forms?|documents?|paperwork)\b/i,
  // Bug hunter Dec 18 (night): the 18:06 UTC test bank got "We are updating the contract and invoice details to ensure
  // they match exactly" past the shape above, which had no changing verb (capcut-chris-corrected-invoice-promise-dec1,
  // rules 4, 6, 86)
  /\b(we('| a)re|(our|the) team('s| is)) (now |currently |already |still |just )?(updating|correcting|revising|amending|fixing|aligning|adjusting|reissuing|re-issuing|redoing|changing|editing)\b[^.\n?]{0,60}\b(invoices?|contracts?|agreements?|w-?9|w-?8|documents?|billing details|paperwork)\b/i,
  // Bug hunter Dec 2 (09:00 UTC): the 07:26 UTC test bank still got "We are checking the DM automation and we will send
  // over the OneLink, ... and the first video's Ad Code" ('checking' was missing here, and the ad code sat too far from
  // 'send' for FILLER) and "We will also provide the W-9 and invoice for payment" (capcut-lindsay-names-harsh-dec1).
  /\bwe('| a)re (now |currently |already |still )?(checking|looking into|testing|verifying|investigating)\b[^.\n?]{0,100}\b(and|then) (we )?(will|'ll) (send|share|get|provide|follow up)\b/i,
  // Bug hunter Dec 2 (17:00 UTC): the 13:47 UTC test bank got "Our team is reviewing the contract and invoice details so
  // we can update them to match consistently" past every shape above ('our team' subject, 'so we can update' instead of
  // 'and send'), capcut-chris-corrected-invoice-promise-dec1 (rules 4, 6, 86)
  /\b(we('| a)re|(our|the) team('s| is)) (now |currently |already |still )?(reviewing|checking|looking (in)?to|looking over|going (through|over)|working on)\b[^.\n?]{0,100}\b(so (that )?(we|they) can|in order to|to) (update|correct|fix|revise|amend|align|adjust|reissue|re-issue|match)\b/i,
  /\b(our|the) team (will|'ll|is going to) (also )?(update|correct|fix|revise|amend|adjust|redo|reissue|re-issue|align|change|send|prepare)\b[^.\n?]{0,60}\b(invoices?|contracts?|agreements?|w-?9|w-?8|documents?|billing details)\b/i,
  // Bug hunter Dec 7: test bank atoms-lindsay-demo-promise-dec1 BROKEN at 16:36 UTC with "We will share the website demo
  // and design mockups for your review before filming begins": a bare promise of a demo, mockup or prototype nobody on
  // our side confirmed (rules 4, 86), without the "preparing ... and will share" shape above
  /\b(we|our team|the team)('ll| will|'re going to| are going to| is going to)\s+(also |then |now )?(share|send|provide|get|prepare|put together|deliver)\b[^.\n?]{0,60}\b(demos?|mock-?ups?|prototypes?|wireframes?|design (files?|previews?|concepts?))\b/i,
  // System check Dec 15 (afternoon): test bank atoms-lindsay-demo-promise-dec1 BROKEN again at 07:00 UTC with "I am
  // currently working on the website design mockups to share with you for review": an 'I am working on' subject with a
  // demo or mockup nobody on our side confirmed got past both shapes above (rules 4, 86)
  /\b(i'?m|i am|we'?re|we are|(our|the) team('s| is)|(brad|chris|lindsay|valeri|duncan|nicole|emtech) is)\s+(now |currently |already |still |busy )?(working on|preparing|putting together|creating|building|designing|making|finali[sz]ing)\b[^.\n?]{0,60}\b(demos?|mock-?ups?|prototypes?|wireframes?|design (files?|previews?|concepts?))\b/i,
  // Bug hunter Dec 11: test bank holo-valeri-when-seen-nov24 BROKEN at 03:46 UTC with "we are checking our logs to see
  // when the ad was active": a status claim that someone on our side is looking it up, with no answer and no "and will
  // send" for the shapes above. Only Harsh has that answer (rule 4), so it waits for him.
  /\b(we('| a)re|i('| a)m|(our|the) team('s| is))\s+(now |currently |still |just |already )?(checking|looking into|looking through|going through|verifying|double-checking)\s+(our|internal|the)\s+(records?|logs?|data|system|files?|notes|history|dashboard|analytics|calendar|schedule|end)\b/i,
  // Bug hunter Dec 11 (20:45 UTC): the 19:26 UTC test bank got "I am checking on this with the team now." for the same
  // case. A bare "checking on / looking into this" or "checking with the team" says someone is looking it up and gives
  // nothing (rule 4); "checking in" (a follow-up) and a question are left alone.
  /\b(we('| a)re|i('| a)m|(our|the) team('s| is))\s+(now |currently |still |just |already )?(checking|looking)\s+(on|into)\s+(this|that|it|these|those)\b/i,
  /\b(we('| a)re|i('| a)m)\s+(now |currently |still |just |already )?(checking|confirming)\s+with\s+(the|our)\s+team\b/i,
  // System check Dec 14 (CapCut x Lindsay): an auto-sent chase told Sophie "we're getting our bank address to you
  // separately", a promise of details only Harsh gives (rule 89) that nobody had sent or agreed to send.
  /\b(we('| a)re|we('ll| will)|i('| a)m|i('ll| will))\s+(also |now |just |currently )?(getting|get|sending|send|forwarding|sharing|share)\s+(our|the|chris's|lindsay's|duncan's|brad's|valeri's|the creator's)\s+(bank|banking|payment|paypal|wire|wise|account|remittance)\s+(details?|address|info(rmation)?)\b[^.\n?]{0,60}\b(separately|shortly|soon|later|in a separate email|to you)\b/i,
];
// Things only Harsh can give the brand (rules 6, 89): a promise to send one is held, except a plain next step that waits
// on the brand ("once we have your billing details, we will send the invoice"). Bug hunter Dec 6 (16:36 UTC test bank,
// capcut-lindsay-names-harsh-dec1 BROKEN): "We will have the team check the automation and get the OneLink and the ad
// codes over to you" and "our team will review the contract and send the invoice" got past because the verb had to
// follow "we will" directly; a subject that hands the work to the team, with a step before the verb, counts too.
// System check Dec 26 (night): the 16:23 UTC test bank (after a new lesson) scored capcut-lindsay-names-harsh-dec1 BROKEN
// again with "I will check on the automation setup and send over the OneLink directly", "I will also make sure to send
// over the ad code for the first video" and "For the W-9 form and the invoice, we will complete and send those over":
// an "I will" subject, a "make sure to" step, and the item named BEFORE the promise all got past. Same rule (6, 89, 90).
const ONLY_HARSH = /\b(we('ll| will)|i('ll| will)|(our|the) team (will|'ll|is going to))\s+(also |then |now |just )?(?:make sure (?:to |that we |that i )?|be sure to )?(?:(?:have|ask|get) (?:the |our )?team (?:to )?|[a-z]+(?: [a-z]+){0,6}? (?:and|then) )?(send|provide|share|get|prepare|complete|fill out|fill in|pass)\b[^.\n?]{0,120}\b(ad ?codes?|spark (ad )?codes?|one ?links?|affiliate links?|attribution links?|tracking links?|w-?9|w-?8(-?ben)?|invoices?)\b/i;
const ONLY_HARSH_ITEM_FIRST = /\b(ad ?codes?|spark (ad )?codes?|one ?links?|affiliate links?|attribution links?|tracking links?|w-?9|w-?8(-?ben)?)\b[^.\n?]{0,80}\b(we|i)('ll| will)\s+(also |then |now |just )?(?:make sure to |be sure to )?(send|provide|share|get|prepare|complete|fill out|fill in)\b/i;
const WAITS_ON_BRAND = /\b(once|when|as soon as|after|upon|if)\b/i;
export function promisesWork(body) {
  return String(body || '').split(/(?<=[.!])\s+|\n+/).some((x) => !/\?\s*$/.test(x)
    && (PROMISE_WORK.some((re) => re.test(x)) || ((ONLY_HARSH.test(x) || ONLY_HARSH_ITEM_FIRST.test(x)) && !WAITS_ON_BRAND.test(x))));
}

// true when an email asks the brand for its company / billing details (the ask the invoice waits on). Pure.
export function asksBillingDetails(body) {
  const t = String(body || '');
  if (!/\b(billing (details|info|information|address|email)|registered company name|company'?s? (billing|legal) (details|name)|tax id|vat (number|or tax id))\b/i.test(t)) return false;
  // System check Dec 15 (afternoon): "For invoicing, we use Stripe, and we need your legal company name, billing address,
  // billing email" is the same ask without a question (test bank polar-valeri-how-to-pay-dec3 BROKEN at 07:00 UTC)
  return /\b(could|can|would) you\b[^?]{0,200}\?|\bplease (send|share|provide|let us know)\b|\b(send|share|provide) (us |over )?(your|the)\b[^.\n]{0,40}\bbilling\b|\b(we|i)( will|'ll| would|'d)? (just |still |also )?need (your|the brand'?s|the company'?s)\b[^.\n]{0,80}\b(billing|company name|legal name|tax id|vat)\b/i.test(t);
}

// The brand's newest message asks how to pay US, or for OUR payment / bank / billing details ("let me know the best way
// to send over payment", "how should we pay you?", "please share your bank details"). That answer is Harsh's (rule 62),
// so a reply that asks for THEIR billing details instead never sends itself. Bug hunter Dec 5: test bank
// polar-valeri-how-to-pay-dec3 was BROKEN at 09:56 UTC (lesson with no code guard): the writer answered Ushni's "how
// should we pay you?" by asking for Polar's billing details. Returns the sentence or ''. Pure.
export function asksHowToPayUs(text) {
  const latest = latestPart(String(text || '').replace(/^From:[^\n]*\n+/i, '')).replace(/\s+/g, ' ');
  for (const s of latest.split(/(?<=[.?!])\s+/)) {
    const ask = /\?\s*$/.test(s) || /\b(?:please|kindly|could you|can you|would you|let (?:me|us) know|advise|tell (?:me|us))\b/i.test(s);
    if (!ask) continue;
    const how = /\b(?:how|where|what(?:'s| is) the (?:best|preferred|easiest) (?:way|method)|best way|preferred (?:way|method))\b[^.?!]{0,60}\b(?:pay|payment|send (?:over )?(?:the )?(?:money|funds|payment)|transfer|remit|wire)\b/i.test(s);
    // System check Dec 26 (morning): "Could you please send us your Wise account details, or any other payment option you
    // prefer, so we can complete your payment today?" (Luma AI x Lindsay) slipped past, and the reply asked NJ Agency for
    // billing details we already had. Payment platforms (Wise, Payoneer, Revolut...) and "payment option/method you
    // prefer" count as asking how to pay us.
    const yours = /\b(?:your|the creator'?s|(?:chris|brad|lindsay|valeri|duncan|nicole|emtech)'s)\s+(?:bank(?:ing)?|paypal|wise|payoneer|revolut|venmo|zelle|payment|wire|remittance|billing)\s+(?:account\s+)?(?:details|info(?:rmation)?|account|address|email|id)\b/i.test(s)
      || /\b(?:payment|payout)\s+(?:option|method)s?\s+(?:you|that you)\s+(?:prefer|would prefer|like|use|accept)\b|\byour preferred (?:payment|payout)\b/i.test(s);
    if (how || yours) return s.trim().slice(0, 240);
  }
  return '';
}

// The Billing Request Sent date a sent email should leave on its deal: today, when it asks for billing details and the
// deal does not already show an ask today. An Invoice already carries the invoice, so it is never the ask. Bug hunter
// Dec 2: Tripo 3D x Lindsay's 19:08 UTC "Billing details" email (ad code + billing ask) left the date empty and the
// heartbeat sent billing_on_approval asking again 9 minutes later. Pure.
export function billingAskStamp({ kind = '', body = '', requested = '', today = '' } = {}) {
  if (kind === 'Invoice' || !asksBillingDetails(body)) return null;
  return String(requested || '').slice(0, 10) === today ? null : today;
}

// Our own people are never named to a brand as the one we are waiting on (CapCut x Lindsay, Dec 1 18:32 UTC: the hourly
// reply check told Sophie 'we'll need to get those details from Harsh and send them over separately'; morning check
// Dec 2, lesson 'Ask Harsh for things only we have' seen 9 times). The greeting line is left alone. Pure.
// Former staff stay in this guard: old notes can still carry their names (system check, Dec 24).
const INTERNAL_PEOPLE = new RegExp(`\\b(Harsh|Pratham|Prateek|Prabal|Sumith|Parvez|Abhishek|Shreya|${FORMER_STAFF.join('|')})\\b`);
export function namesInternal(body) {
  const lines = String(body || '').replace(/<br\s*\/?>/gi, '\n').split('\n').filter((l) => !/^\s*(hi|hey|hello|dear)\b/i.test(l));
  return lines.some((l) => INTERNAL_PEOPLE.test(l));
}

// A chase that treats our stated position on a disputed term as open: "we know the deliverable scope is still being
// resolved", "once we settle the deliverable". PM LESSONS 'A follow-up never concedes a disputed term on our behalf'
// (Flova AI x Duncan, Dec 1: follow-up 8 conceded long-form vs short-form though our side told Niko on Nov 2 short-form
// was agreed; morning check Dec 2, rule 91) had no code guard. Settling the dispute is Harsh's call. Pure.
const TERM = String.raw`(?:scope|deliverables?|rate|price|pricing|fee|terms?|format|usage rights|exclusivity|number of (?:videos|reels|posts))`;
const CONCEDE = [
  new RegExp(String.raw`\b${TERM}\b[^.\n?]{0,30}\b(?:is|are|remains?)\s+(?:still\s+)?(?:being\s+)?(?:resolved|discussed|worked out|finali[sz]ed|sorted(?: out)?|under discussion|open|pending|unresolved|up in the air|tbd|to be (?:confirmed|agreed|decided))\b`, 'i'),
  new RegExp(String.raw`\bonce\s+(?:we|both sides|everyone|you and we)\s+(?:have\s+)?(?:settle|settled|agree on|agreed on|align on|aligned on|resolve|resolved|finali[sz]e|finali[sz]ed|sort out|sorted out|confirm|confirmed)\b[^.\n?]{0,30}\b${TERM}\b`, 'i'),
  // System check Dec 5 (Flova AI x Duncan, rule 91 for the third time): "the deliverable scope is still in dispute"
  // (Dec 4) and "there's a pending question about the deliverable scope" (Dec 5) slipped past the two patterns above
  new RegExp(String.raw`\b${TERM}\b[^.\n?]{0,30}\b(?:is|are|remains?)\s+(?:still\s+)?(?:in dispute|disputed|contested|in question|being disputed)\b`, 'i'),
  new RegExp(String.raw`\b(?:pending|open|outstanding|unresolved|ongoing)\s+(?:question|issue|point|matter|discussion|dispute|disagreement)s?\s+(?:about|on|around|regarding|over|with)\s+(?:the\s+)?[^.\n?]{0,25}\b${TERM}\b`, 'i'),
  new RegExp(String.raw`\b(?:dispute|disagreement|misunderstanding|confusion)\s+(?:about|on|around|regarding|over)\s+(?:the\s+)?[^.\n?]{0,25}\b${TERM}\b`, 'i'),
];

// A follow-up or chase that concedes a disputed term loses that sentence and keeps its ask, so the chase goes out
// asking only for the open item instead of waiting for Harsh (Flova AI x Duncan follow-up 8 was held on Dec 1, Dec 4
// and Dec 5 for the same concession; system check Dec 5). Only when a question is left; otherwise the body is
// returned unchanged and checkDraft holds it. Pure.
export function dropConcessions(body) {
  const src = String(body || '');
  const lines = src.split('\n');
  let changed = false;
  const kept = lines.map((line) => {
    if (/^\s*(hi|hey|hello|dear|best|thanks|cheers|regards|thank you)\b/i.test(line)) return line;
    const parts = line.split(/(?<=[.!])\s+/);
    const keep = parts.filter((p) => !concedesDispute(p));
    if (keep.length !== parts.length) changed = true;
    return keep.join(' ');
  });
  if (!changed) return src;
  const out = kept.join('\n').replace(/\n{3,}/g, '\n\n');
  const middle = out.split('\n').filter((l) => l.trim() && !/^\s*(hi|hey|hello|dear|best|thanks|cheers|regards|thank you)\b/i.test(l) && !/'s Team\s*$/.test(l));
  return middle.some((l) => /\?/.test(l)) ? out : src;
}
export function concedesDispute(body) {
  return String(body || '').split(/(?<=[.!])\s+|\n+/).some((x) => {
    // A question asks; but a concession stapled in front of it ("We know the scope is still being resolved, but could
    // you share feedback?") still counts, so only the part before the question is read
    if (/\?\s*$/.test(x)) { const lead = x.match(/^([^?]*?),\s*(?:but|so|and|could|would|can)\b/i); if (!lead) return false; x = lead[1]; }
    return CONCEDE.some((re) => re.test(x));
  });
}

// An AI reply that tells the brand in its own words what the editor is doing with their notes ("The editor is making
// the final adjustments now and we'll publish with the tracking link"). Brand change notes get only the fixed
// video_changes_ack (rule 5); PM LESSONS 'Brand change notes go to the editor' was seen 5 times with no code guard for
// this shape (Dreamina x Chris, Dec 7 17:32 UTC: a Reply draft after the 16:13 ack; second reader flagged it, morning
// check Dec 8 rejected it). The fixed templates (video_eta: "Our editor is working through your feedback") are
// Harsh's wording and are let through in createDraft. Questions are left alone. Pure.
const EDITOR_NARRATION = /\b(?:the|our)\s+(?:video\s+)?(?:editor|editors|editing team|edit team)\s*(?:'s|'re|\s+is|\s+are|\s+has|\s+have|\s+will|'ll)\s+(?:now\s+|currently\s+|already\s+|still\s+|busy\s+|just\s+)?(?:making|working on|working through|applying|doing|finishing|adding|implementing|handling|on|started on|begun|begin|make|apply|add|finish)\b[^.\n?]{0,40}\b(?:adjustments?|changes?|edits?|tweaks?|fixes|revisions?|notes|feedback|updates?)\b/i;
// The same narration in the first person, with no editor named: "We are applying those two changes now, and we will use
// the updated tracking link" (test bank dreamina-chris-editor-adjusting-dec7 stayed stillBroken after 33793e3 because
// the writer dropped the word "editor"; afternoon check Dec 8). A revised cut that hands over the link ("Here's the
// revised cut with the changes") and the fixed ack are untouched.
const WE_NARRATION = /\b(?:we\s+are|we're|we\s+are\s+now|we're\s+now)\s+(?:now\s+|currently\s+|already\s+|busy\s+|just\s+)?(?:applying|making|adding|implementing|incorporating|working\s+on|working\s+through|handling|finishing|doing)\s+(?:those|these|the|your|all|both)?\s*(?:two|2|three|3|final|requested|last)?\s*(?:changes?|edits?|tweaks?|fixes|revisions?|adjustments?|notes|updates?)\b/i;
// And in the future tense: "We will make those two changes to show the logo ... and use the updated tracking link before
// we publish" (same test bank case, still broken at 18:20 UTC Dec 8 after c614ca2; bug hunter). A sentence about the
// script is script work and is left to the script guards. Bug hunter Dec 11: "We will incorporate those changes and use
// the updated tracking link for the final version of the video" (same case, BROKEN at 06:56 UTC) got past all three
// shapes because none knew "incorporate", so it is an edit verb in each of them now.
const WE_WILL_NARRATION = /\b(?:we\s+will|we'll|we\s+shall)\s+(?:now\s+|then\s+|just\s+|go\s+ahead\s+and\s+)?(?:make|apply|add|implement|incorporate|handle|do|finish|action|get\s+(?:to\s+work|started|going|working)\s+on|start\s+(?:working\s+)?on|begin\s+(?:working\s+)?on|work\s+on)\s+(?:those|these|the|your|all|both|all\s+the|both\s+the|all\s+of\s+the)?\s*(?:two|2|three|3|four|4|final|requested|last)?\s*(?:changes?|edits?|tweaks?|fixes|revisions?|adjustments?|notes|updates?)\b/i;
// And any first-person edit verb, whatever the object, when the same sentence ties it to the cut or the publish: "We will
// apply those two logo placements and update the text at 24 to 29 seconds as requested, and we are also swapping in the
// updated tracking link before we send over the revised cut" (same test bank case, BROKEN again at 18:10 UTC Dec 10;
// bug hunter). Caption and hashtag work is posting, not the editor's (rule 72), so it is left alone.
const WE_EDIT_FOR_CUT = /\b(?:we\s+will|we'll|we\s+shall|we\s+are|we're|and\s+will|and\s+we'll)\s+(?:now\s+|then\s+|just\s+|also\s+|currently\s+|go\s+ahead\s+and\s+)?(?:apply|applying|incorporate|incorporating|make|making|add|adding|update|updating|swap|swapping|replace|replacing|adjust|adjusting|change|changing|fix|fixing|tweak|tweaking|move|moving|insert|inserting|trim|trimming|cut|cutting|shorten|shortening|remove|removing|re-?record|re-?recording)\b/i;
// System check Dec 14 (test bank 07:40 UTC, dreamina-chris-editor-adjusting-dec7 BROKEN): "We have received your notes and
// will incorporate the logo placements and the subtitle text into the video" slipped through because the "we" sits before
// "have received", so "and will" / "and we'll" now count as the same first-person edit as "we will".
// Bug hunter Dec 13 (Atoms x Lindsay, test bank 15:26 UTC): "We will swap out the screenshots ... for actual screen
// recordings, trim the Skool mention ..., and replace the Christmas clip with the new 4K version" slipped through: the
// cut's own material (screenshots, screen recordings, clips, footage, b-roll, a mm:ss timestamp) and "the new 4K version"
// tie a sentence to the cut as surely as "the video" does.
const CUT_OR_PUBLISH = /\b(?:revised|updated|new|final)\s+(?:[\w-]+\s+)?(?:cut|version|video|edit|clip)\b|\b(?:screenshots?|screen\s+recordings?|clips?|footage|b-?roll)\b|\b\d{1,2}:\d{2}\b|\bbefore\s+(?:we\s+)?(?:publish|post|send|share|go\s+live)|\bthe\s+(?:cut|video)\b|\b\d{1,2}\s*(?:to|-)\s*\d{1,2}\s*seconds\b|\blogo\b/i;
// And in the past tense with no cut to show for it: "We have made the two changes as requested, adding the Dreamina AI
// logo ... and we have updated the tracking link" (same test bank case, BROKEN at 03:46 UTC Dec 11; bug hunter). It
// tells the brand the edit is done when nobody has sent a revised cut. A reply that hands over the cut's link is left alone.
const WE_DID_EDITS = /\bwe(?:'ve|\s+have)\s+(?:now\s+|already\s+|just\s+|also\s+)?(?:made|applied|added|implemented|done|completed|finished|inserted|updated|swapped|replaced|fixed|adjusted)\b/i;
const EDIT_NOUN = /\b(?:changes?|edits?|tweaks?|fixes|revisions?|adjustments?)\b/i;
// Bug hunter Dec 13 (Atoms x Lindsay, hourly reply check 07:32 UTC): "We've got all four edits and are working on the
// revised cut now, incorporating the screen recordings ..." got past every shape above because the subject "we" sits
// before "got", not before "are working". A sentence where we (or "and are", with the "we" earlier) are working on,
// preparing or finishing the cut or the edits narrates the editor's work the same way. Script work is left alone.
const WORKING_ON_CUT = /\b(?:we\s+are|we're|and\s+are|we\s+are\s+now)\s+(?:now\s+|currently\s+|already\s+|busy\s+|just\s+|also\s+)?(?:working\s+on|working\s+through|putting\s+together|preparing|finishing|finali[sz]ing|incorporating|applying|making|adding|swapping|replacing)\b/i;
const CUT_OR_EDITS = /\b(?:revised|updated|new|final|next)\s+(?:cut|version|video|edit|draft)\b|\b(?:the|your)\s+(?:cut|video)\b|\b(?:all\s+)?(?:two|three|four|five|\d)\s+(?:edits|changes|fixes|notes)\b/i;
// Riverside x Duncan, test bank Dec 24 (riverside-second-ack-promise-dec6, BROKEN at 04:00 UTC): "I have passed this
// note to our editor ... We will get the revised version over to you for your final approval" slipped past the patterns
// above, which knew "the editor is making" and "we are applying" but not "I passed the note to our editor" or "we will
// get the revised version to you". Change notes get only the fixed acknowledgement (rules 5 and 62).
const PASSED_TO_EDITOR = /\b(?:I|we)(?:'ve|\s+have)?\s+(?:just\s+|now\s+|already\s+|also\s+)?(?:passed|forwarded|sent|shared|handed|relayed)\s+(?:this|these|that|those|the|your|all|both)\s+(?:\w+\s+)?(?:notes?|feedback|comments?|changes?|requests?)\s+(?:on\s+|over\s+|along\s+)?(?:to|with)\s+(?:our|the)\s+(?:video\s+)?(?:editor|editors|editing team|edit team)\b/i;
const WE_WILL_SEND_REVISED = /\b(?:we\s+will|we'll|we\s+shall)\s+(?:then\s+|now\s+|soon\s+)?(?:get|send|share|deliver|have)\s+(?:the|a|your)\s+(?:revised|updated|new|corrected|fixed)\s+(?:cut|version|video|edit)\b/i;
export function narratesEditorWork(body) {
  const text = String(body || '').replace(/<br\s*\/?>/gi, '\n');
  const hasLink = /https?:\/\//i.test(text);
  return text.split(/(?<=[.!])\s+|\n+/).some((x) => !/\?\s*$/.test(x) && (EDITOR_NARRATION.test(x) || (!/\bscript\b/i.test(x) && (PASSED_TO_EDITOR.test(x) || WE_WILL_SEND_REVISED.test(x))) || WE_NARRATION.test(x) || (!/\bscript\b/i.test(x) && !/\b(?:caption|hashtags?)\b/i.test(x) && WORKING_ON_CUT.test(x) && CUT_OR_EDITS.test(x)) || (!/\bscript\b/i.test(x) && !/\b(?:caption|hashtags?)\b/i.test(x) && !hasLink && WE_DID_EDITS.test(x) && (CUT_OR_PUBLISH.test(x) || EDIT_NOUN.test(x))) || (!/\bscript\b/i.test(x) && (WE_WILL_NARRATION.test(x) || (WE_EDIT_FOR_CUT.test(x) && CUT_OR_PUBLISH.test(x) && !/\b(?:caption|hashtags?)\b/i.test(x))))));
}

export function checkDraft({ body = '', creator = '', threadId = '', sources, brandText = '', bankSource = '' }) {
  let out = String(body || '');
  const issues = [];
  { const bank = echoesBrandBank(out, [bankSource, brandText].filter(Boolean).join('\n')); if (bank.length) issues.push(`it gives the brand's own bank details back to them as ours (${bank.join(', ')}): those are the brand's account, never ours and never on our invoice. Reject it and reissue the invoice with the fields they listed`); }
  const made = inventedCodes(out, sources);
  if (made.length) issues.push(`it gives the brand ${made.join(', ')}, which is not in their email, the deal or your WhatsApp answer: it was made up. Reject it and send the real value from WhatsApp`);
  const price = inventedAmounts(out, sources);
  if (price.length) issues.push(`it quotes the brand ${price.join(', ')}, a price that is not in their email, the deal or your WhatsApp answer: it was made up. Reject it and send the real price from WhatsApp`);
  // A Message-ID (has "@") stored as the Gmail thread: the email would not land in the brand's thread
  if (/@/.test(String(threadId || ''))) issues.push('the deal has an email Message-ID where the Gmail thread id should be, so this may not land in the brand\'s thread');
  if (creator) out = out.replace(/(\n\s*(?:Best|Thanks|Cheers|Regards|Thank you),?\s*\n\s*)([A-Z][\w ]{1,30})'s Team(\s*)$/i, (m, pre, name, end) => (name.trim().toLowerCase() === String(creator).toLowerCase() ? m : `${pre}${creator}'s Team${end}`));
  if (PLACEHOLDER.test(out)) issues.push('it still has a placeholder in it');
  if (FILLER.test(out)) issues.push('it promises to send something later instead of giving it (ask on WhatsApp what to send, or reject)');
  if (concedesDispute(out)) issues.push('it treats a disputed term (scope, rate, deliverables) as still open on our behalf: settling it is your call, so the chase should ask only for the open item');
  if (narratesEditorWork(out)) issues.push('it tells the brand in its own words what the editor is doing with their notes: change notes get only the fixed acknowledgement, and the revised cut goes back when the editor is done');
  if (promisesWork(out)) issues.push('it promises work nobody on our side agreed to (a corrected invoice, a document to review and send back, something being prepared): ask on WhatsApp what to send, or reject');
  if (claimsUnprovenPost(out, sources)) issues.push('it tells the brand the video is already published or live, but nothing shows a live post link: check the post status before it goes')
  if (AGREE_SIGN.test(out) || AGREE_SIGN_LATER.test(out) || AGREE_SIGN_NOW.test(out)) issues.push('it tells the brand we will sign their contract or agreement: signing is your decision');
  if (claimsSetupDone(out)) issues.push('it says something is already set up, uploaded or working, which nobody on our side confirmed: check it before it goes');
  if (promisesDelivery(out)) issues.push('it promises the brand a delivery time ("by EOD today", "by Friday") that nobody on our side gave: the date is yours to confirm on WhatsApp');
  if (offersWayOut(out)) issues.push('it offers the brand a way out of the deal ("if you prefer to cancel the project"): ending a deal is your call, so the email asks only for what they owe (rule 76)');
  if (judgesNewOffer(out, brandText)) issues.push('it joins or turns down a new offer for the creator (a referral, affiliate or ambassador program, a rev-share or retainer) that you never answered: that is your call, so tell the PM on WhatsApp yes or no and the reply carries it (rule 135)');
  if (agreesToDate(out)) issues.push('it agrees to a date for us (a go-live or delivery date the brand asked about): only you can confirm a date');
  if (passesToTeam(out)) issues.push('it tells the brand we passed their asks to our team instead of answering them: ask on WhatsApp for what only you have, or reject');
  if (claimsAccountType(out)) issues.push('it tells the brand which kind of account (company or personal) the payment goes to: that is your answer to give');
  if (acceptsPaymentMethod(out)) issues.push('it agrees to a payment method for us (PayPal, wire, bank transfer): how we get paid is your answer to give');
  if (claimsOwnMotive(out)) issues.push('it explains why we did something (or what the creator intends) in words you did not give: the reason is yours to give');
  if (IGNORE_LAST.test(out)) issues.push('it asks the brand to ignore or disregard an earlier email: that is only for a critical error, so it is your call');
  if (namesInternal(out)) issues.push('it names someone on our team to the brand (who we are waiting on inside NOOCAP): ask on WhatsApp for what they need and send that instead');
  { const q = asksWhenNewest(brandText); if (q && !givesWhen(out)) issues.push(`the brand's newest message asks when ("${q.slice(0, 120)}") and this gives no date or timeline: the date is yours to give, so answer on WhatsApp and the reply carries it`); }
  { const w = ignoresPayLimit(out, brandText); if (w) issues.push(`${w}: which of those ways we take is your answer to give (rule 115)`); }
  { const q = movedThreadNewest(brandText); if (q) issues.push(`the brand moved this conversation to another thread ("${q.slice(0, 120)}"): the reply goes in the new thread, so point the deal's Thread ID and Message ID there and answer every ask of the newest email once (rule 118)`); }
  { const q = asksCaptionNewest(brandText); if (q && !givesCaption(out)) issues.push(`the brand's newest message asks for the caption ("${q.slice(0, 120)}") and this holds no caption: the caption is on the card's Post Caption or in the approved script's CAPTION section, so the reply carries it (rule 100)`); }
  if (brandText && asksBillingDetails(out)) { const q = asksHowToPayUs(brandText); if (q) issues.push(`the brand asked how to pay us ("${q.slice(0, 120)}"), and this asks for their billing details instead: how they pay is your answer to give`); }
  // System check Dec 27 (test bank luma-lindsay-wise-or-other-payment-option-dec26, still broken): Upendra asked for our
  // Wise details "or any other payment option you prefer", and the writer answered "we will send over our Stripe details
  // separately", a promise with no link and no details. A reply to a how-to-pay ask carries the pay link or the details
  // Harsh chose (rule 115), or it waits for him.
  else if (brandText && !issues.some((i) => /how to pay us/.test(i))) { const q = asksHowToPayUs(brandText); if (q && !/https?:\/\/|\b(?:IBAN|SWIFT|BIC|routing|account (?:number|no)|sort code|paypal\.me|[\w.+-]+@[\w-]+\.[\w.]+)\b/i.test(out)) issues.push(`the brand asked how to pay us ("${q.slice(0, 120)}"), and this gives no pay link or payment details: point to the invoice link already sent or add the details you choose (rule 115)`); }
  return { body: out, issues };
}

// System check, Dec 22 afternoon: test bank capcut-brad-answer-newest-nov19 failed again at 07:00 UTC (after 1d9ba91,
// which only touches region sentences). Alisa's newest lines asked "can the video be produced within this week or the
// next? If not please tell us your earliest timeline", and the writer answered the older quoted question ("we can produce
// the video using the original script") with no timeline at all. FILLER stops a made-up date, but a reply that simply
// skips the timing slipped through. A brand whose NEWEST message (above the quoted history) asks when gets a date only
// Harsh has (rules 6, 44), so a reply carrying no date or timeline is held for him. Pure.
const WHEN_ASK = /\b(?:timeline|time ?frame|eta|how soon|how long will|by when|what date|which date|earliest|expected (?:date|delivery|timing)|go-?live date|posting date|delivery date|within this week or (?:the )?next|when (?:can|will|could|would|do|does|is|are|should|might)\b[^.?\n]{0,80}\?)/i;
const QUOTE_HEAD = /^(?:-{2,}\s*)?(?:On\s.{4,200}?wrote:?|-{2,}\s*On\s.{4,200}?wrote\s*-*|>.*|-{3,}\s*Original Message\s*-{3,}|From:\s.+\s<?[\w.+-]+@[\w.-]+>?\s*$)/im;
export function asksWhenNewest(text = '') {
  const t = String(text || '').replace(/^From:[^\n]*\n+/i, '');
  const head = t.search(QUOTE_HEAD);
  const newest = head >= 0 ? t.slice(0, head) : t;
  const m = newest.match(new RegExp(`[^.!?\\n]*${WHEN_ASK.source}[^.!?\\n]*[.!?]?`, 'i'));
  return m ? m[0].trim() : '';
}
// Bug hunter, Dec 22 (rule 100): test bank teamily-brad-caption-benefits-dec14 broke again at 16:46 UTC, the writer
// answering Alyssa's "could you send the caption with the benefits of joining the group" with a promise to send it
// later. Rule 100 only had a lesson, no guard. A brand whose NEWEST message asks for the caption gets the caption
// (from the card's Post Caption or the approved script's CAPTION section), so a reply that holds none is held. Pure.
const CAPTION_ASK = /\b(?:send|share|provide|give|need|get|confirm|draft|write|update|revise|what(?:'s| is| will be)?)\b[^.?!\n]{0,60}\bcaptions?\b|\bcaptions?\b[^.?!\n]{0,60}(?:\bfor (?:our |us to )?(?:review|approval)\b|\?)/i;
const REQUEST = /\?|\b(?:please|kindly|could you|can you|would you|send us|share with us|we need|we'd need|let us know)\b/i;
export function asksCaptionNewest(text = '') {
  const t = String(text || '').replace(/^From:[^\n]*\n+/i, '');
  const head = t.search(QUOTE_HEAD);
  const newest = head >= 0 ? t.slice(0, head) : t;
  const hit = newest.split(/(?<=[.!?])\s+|\n+/).find((x) => CAPTION_ASK.test(x) && REQUEST.test(x));
  return hit ? hit.trim() : '';
}
// Rule 118 (Runway AI x Chris, Dec 22): "I've started a new email thread, please check it" means the deal follows the
// brand to the new thread and nothing more goes into this one; the night check had to reject three held drafts, one a
// billing ask into the old thread. The lesson had no code guard (bug hunter Dec 23): a reply to a brand whose NEWEST
// message in this thread sends us to another thread is held for Harsh. Pure.
const MOVED_THREAD = /\b(?:started|starting|opened|created|moved|moving|continu(?:e|ing))\b[^.?!\n]{0,40}\b(?:a\s+|the\s+)?(?:new|separate|different|fresh|another)\s+(?:e-?mail\s+)?(?:thread|chain)\b|\b(?:reply|respond|continue|check|see)\b[^.?!\n]{0,30}\b(?:the|that|our|my)\s+(?:new|other|separate)\s+(?:e-?mail\s+)?(?:thread|chain)\b/i;
export function movedThreadNewest(text = '') {
  const t = String(text || '').replace(/^From:[^\n]*\n+/i, '');
  const head = t.search(QUOTE_HEAD);
  const newest = head >= 0 ? t.slice(0, head) : t;
  const hit = newest.split(/(?<=[.!?])\s+|\n+/).find((x) => MOVED_THREAD.test(x));
  return hit ? hit.trim() : '';
}
// Does the draft carry a caption? A "Caption:" label with text, hashtags or @handles, or a quoted passage of 30+ chars. Pure.
export function givesCaption(body = '') {
  const t = String(body || '').replace(/<br\s*\/?>/gi, '\n');
  return /\bcaption\b[^\n]{0,80}?[:\-–]\s*\S[^\n]{20,}/i.test(t) || /(?:^|\s)#[A-Za-z]\w{2,}/.test(t) || /(?:^|\s)@[A-Za-z][\w.]{2,}/.test(t) || /["“][^"”\n]{30,}["”]/.test(t);
}
export function givesWhen(body = '') {
  return /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b|\bmay\s+\d|\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\b\d{1,2}(?:st|nd|rd|th)\b|\b\d{1,2}[\/.]\d{1,2}\b|\b(?:this|next|coming) week\b|\btomorrow\b|\bwithin \d+\b/i.test(String(body || '').replace(/<br\s*\/?>/gi, '\n'));
}

export function invoiceEmailFilter(stripeInvoice) {
  const id = (String(stripeInvoice || '').match(/in_[A-Za-z0-9]+/) || [''])[0];
  if (!id) return null;
  return { and: [{ property: 'Stripe Invoice', rich_text: { contains: id } }, { or: [{ property: 'Status', select: { equals: 'Draft' } }, { property: 'Status', select: { equals: 'Sent' } }] }] };
}

// A reminder the conversation contradicts, written again from the whole thread with what the check found (Dec 23)
async function rethinkChase({ kind, deal, body, problems }) {
  return writeEmail({ kind, deal, instructions: `A first draft of this reminder was checked against the whole conversation and does not fit it: ${problems.join('; ')}. Read the whole conversation again and write the reminder that fits where things really stand (for example: they already paid and the money is being recalled, they asked us for something first, they gave a date). Keep the invoice number and amount from the draft unless the findings say they are wrong.\n\nThe first draft:\n${String(body).slice(0, 1500)}` });
}

export async function createDraft({ kind, deal, subject, body, to, cc, attach = 'None', video, why, notify = true, sendFrom, leadId, context, files, stripeInvoice, sendFile, sameAs }) {
  // Replies written from a brand email are checked against that email and the deal for made-up codes (Dreamina, Nov 13)
  const sources = kind === 'Reply' && context && !leadId ? [context, deal ? JSON.stringify(deal) : ''].join('\n') : undefined;
  const asWritten = body;
  if (kind === 'Payment chase') body = dropDoneClaims(body);
  if (kind === 'Follow-up' || kind === 'Payment chase') body = dropConcessions(body);
  // Rule 126: no "now that the holidays have passed" before they have, on the brand's calendar (bug hunter Dec 26)
  if (body) body = dropFalseTiming(body);
  // The filters above never cost a payment reminder its question (ChatGPT x Duncan, Dec 31)
  if (kind === 'Payment chase' && body) body = keepPaymentAsk(asWritten, body, deal);
  // A script email never repeats an earlier one word for word, or sendGuard holds it and the brand waits (CapCut x Chris
  // (3), Dec 13; lib/repeatguard.js freshScriptBody)
  if (kind === 'Script' && deal?.id && body) {
    try {
      const { freshScriptBody } = await import('./repeatguard.js');
      const plainBody = String(body).replace(/<br\s*\/?>/gi, '\n');
      const fresh = freshScriptBody(plainBody, await (await import('./memory.js')).readTranscript(deal.id, 60000), (String(why || '').match(/\[from:([^\]]+)\]/) || [])[1]);
      if (fresh !== plainBody) body = fresh;
    }
    catch (e) { console.error('fresh script body', e.message); }
  }
  // Rule 76 near-copy half: a follow-up never copies whole sentences of our earlier emails (the Dec 31 afternoon check's
  // fix 1b36c9f1 was never pushed; bug hunter Dec 31 night rebuilt it, lib/repeatguard.js freshFollowupBody)
  if (kind === 'Follow-up' && deal?.id && body) {
    try {
      const { freshFollowupBody } = await import('./repeatguard.js');
      const plainBody = String(body).replace(/<br\s*\/?>/gi, '\n');
      const fresh = freshFollowupBody(plainBody, await (await import('./memory.js')).readTranscript(deal.id, 60000));
      if (fresh !== plainBody) body = fresh;
    }
    catch (e) { console.error('fresh follow-up body', e.message); }
  }
  // A fixed acknowledgement that would repeat our earlier one word for word is reworded around the brand's new notes,
  // never held for Harsh as a repeat (Renoise x Chris and Fotor x Chris, Dec 16; lib/repeatguard.js freshAckBody)
  if (kind === 'Reply' && deal?.id && body && /\[template:(?:script|video)_changes_ack\]/.test(String(why || ''))) {
    try {
      const { freshAckBody } = await import('./repeatguard.js');
      const plainBody = String(body).replace(/<br\s*\/?>/gi, '\n');
      const fresh = freshAckBody(plainBody, await (await import('./memory.js')).readTranscript(deal.id, 60000), (String(why || '').match(/\[from:([^\]]+)\]/) || [])[1]);
      if (fresh !== plainBody) body = fresh;
    }
    catch (e) { console.error('fresh ack body', e.message); }
  }
  { const c = checkDraft({ body, creator: deal?.creator, threadId: deal?.threadId, sources, brandText: kind === 'Reply' && !leadId ? context : '', bankSource: leadId ? '' : [context || '', deal?.memory || ''].join('\n') }); body = c.body;
    if (sources === undefined) {
      const ps = selfSendPriceSources({ kind, context, deal, leadId });
      const p = ps ? inventedAmounts(body, ps) : [];
      if (p.length) c.issues.push(`it quotes the brand ${p.join(', ')}, a price that is not in this deal, its thread or your WhatsApp answer: it was made up. Reject it and send the real price from WhatsApp`);
    }
    // A fixed reply from Reply Templates is Harsh's own wording, timing line included ("we'll get it posted as soon as
    // possible", billing_on_approval, Nov 18), so only a leftover placeholder or made-up code marks it Needs you. Before
    // this the filler check stamped "Needs you" here and autoHoldReason held it whatever cef6c2dd allowed (Emergent x
    // Chris and CapCut x Chris billing asks sat in Approvals, bug hunter Nov 18)
    // The loop-in reply is Harsh's fixed wording too (Nov 13, "we'll start on the script straight away"): since 7729f99
    // added "straight away" to the filler check it was held as Needs you (Fotor x Duncan, night check Nov 18)
    if (/\[template:[a-z_]+\]/.test(why || '') || /^Loop-in reply/.test(why || '')) c.issues = c.issues.filter((i) => !/promises to send|will sign their contract|explains why we|already set up|agrees to a date|agrees to a payment method|what the editor is doing|delivery time/.test(i));
    // A delivery time Harsh typed on WhatsApp is his to give (api/whatsapp.js "Written from your WhatsApp answer")
    if (/WhatsApp answer/i.test(why || '')) c.issues = c.issues.filter((i) => !/delivery time/.test(i));
    if (c.issues.length && !/^Needs you/i.test(why || '')) why = `Needs you: ${c.issues.join('; ')} · ${why || ''}`;
    // A made-up code is said even on a draft that already needs Harsh, so he never approves it unseen
    // A made-up code is said even on a draft that already needs Harsh, so he never approves it unseen; so is a yes or no
    // to a new offer for the creator (rule 135: the hourly reply check's drafts are all Needs you already)
    else if (c.issues.some((i) => /made up|rule 135/.test(i))) why = `Needs you: ⚠️ ${c.issues.find((i) => /made up|rule 135/.test(i))} · ${String(why || '').replace(/^Needs you:\s*/i, '')}`; }
  // A later video's links that are really the post links we already sent for an earlier one are held for Harsh, even on
  // a draft written from a WhatsApp answer (Upfluence x Duncan, Jan 1: video 1's Nov 16 links went out as video 2's;
  // lib/linkreuse.js)
  if (deal?.id && body && !leadId) {
    try {
      const { relabelsEarlierLinks } = await import('./linkreuse.js');
      const on = relabelsEarlierLinks(String(body).replace(/<br\s*\/?>/gi, '\n'), await (await import('./memory.js')).readTranscript(deal.id, 60000));
      if (on) why = `Needs you: ⚠️ it gives the brand the post links we already sent on ${on} as the links of another video: those are an earlier video's posts. Send the real live links for this video on WhatsApp · ${String(why || '').replace(/^Needs you:\s*/i, '')}`;
    }
    catch (e) { console.error('link reuse check', e.message); }
  }
  body = noDashes(body);
  if (subject) subject = noDashes(subject);
  if (leadId) {
    // One live draft per lead: a newer situation replaces the older draft
    const old = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 10, filter: { and: [{ property: 'Status', select: { equals: 'Draft' } }, { property: 'Lead', relation: { contains: leadId } }] } }).catch(() => ({ results: [] }));
    for (const o of old.results || []) await notion('PATCH', `/pages/${o.id}`, { properties: { Status: { select: { name: 'Rejected' } } } }).catch(() => {});
  } else if (deal?.id) {
    // One email per Stripe invoice: the heartbeat read the deal while Harsh's WhatsApp invoice draft was still a Stripe
    // draft, so a second invoice email for the same Stripe invoice landed in Approvals a minute after the first was sent
    // (ChatGPT x Duncan, in_1UYKs2…, Nov 5). Waiting or already sent, the same invoice is never drafted again.
    if (invoiceEmailFilter(stripeInvoice)) {
      const dup = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 1, filter: invoiceEmailFilter(stripeInvoice) }).catch(() => ({ results: [] }));
      if ((dup.results || []).length) return { skipped: true, reason: 'An email for this Stripe invoice is already waiting or sent', id: dup.results[0].id };
    }
    const existing = await pendingDraft(deal.id, kind);
    // One waiting draft per deal and kind, except: a Reply to a different email thread, or a cut email for a different
    // video (sameAs = text that marks the same item, e.g. its Frame.io link) is a separate email and is kept
    const exBody = existing ? (existing.properties?.Body?.rich_text || []).map((t) => t.plain_text).join('') : '';
    const exThread = existing ? (existing.properties?.['Gmail Thread ID']?.rich_text || []).map((t) => t.plain_text).join('') : '';
    // A file Harsh sent on WhatsApp is a new email of its own, even when another draft for the deal is waiting (system check, Nov 4)
    const other = existing && ((sendFile?.length > 0) || (kind === 'Reply' && deal.threadId && exThread && exThread !== deal.threadId) || (sameAs && !exBody.includes(sameAs)));
    if (existing && !other) return { skipped: true, reason: 'A draft of this kind is already waiting', id: existing.id };
  }
  // Replies stay in the brand's thread: Gmail needs the same subject for that
  const inThread = deal?.threadSubject && (deal?.threadId || deal?.messageRfc);
  // Never address a brand email to our own side (noocapcollab or a creator's own team): use the brand address
  // from the thread's Cc instead, and if there is none, leave To empty so it can't send until someone fills it in
  const addrs = (v) => String(v || '').match(/[\w.+-]+@[\w.-]+\.\w+/g) || [];
  let toAddr = to || deal?.brandEmail || '';
  if (addrs(toAddr).length && addrs(toAddr).every(oursAddr)) {
    const brandCc = addrs(cc || deal?.threadCc || '').find((a) => !oursAddr(a));
    if (brandCc) { cc = [toAddr, cc || deal?.threadCc || ''].join(', '); toAddr = brandCc; }
    else { why = `⚠️ No brand address on this deal, add one in To before sending · ${why || ''}`; toAddr = ''; }
  }
  // An automated no-reply address never receives our email (Panda Security x Chris, Dec 14 night check: follow-up 3 went
  // To no-reply+noreply@luagroup.com, whose auto-notice was the newest 'brand' message): the deal's contact takes To
  // and no-reply addresses leave the Cc
  { const nr = dropNoReply(toAddr, cc || deal?.threadCc || '', deal?.brandEmail); if (nr.changed) { toAddr = nr.to; cc = nr.cc; if (!toAddr) why = `⚠️ No brand address on this deal, add one in To before sending · ${why || ''}`; } }
  // Second reader on every brand email before it reaches Approvals: a problem it finds marks the draft "Needs you" so it
  // is never auto-sent and Harsh sees why (shadow mode only logs). Lead outreach skips it.
  // The loop-in reply is Harsh's own fixed wording with no facts in it (Nov 13): nothing for the second reader to check,
  // and its lessons about contracts flagged it by mistake, so it never sent (Vmake AI x Lindsay)
  // Fixed replies are Harsh's own wording too (Nov 17: the AI second reader called the timing he chose, "within 2 to 3
  // working days", a filler promise and held HoneyBook's script reply). They skip it, which also keeps them free of AI cost.
  // The script-approval email (thanks, we'll film and take care of your points, please give access) is fixed wording that
  // sends on its own: Harsh, Nov 26, "these kind of mails don't need my approval" (Teamily AI x Brad was held for a
  // question in Alyssa's notes)
  if (deal?.id && !leadId && kind !== 'Tool access' && !/^Loop-in reply/.test(why || '') && !/\[template:[a-z_]+\]/.test(why || '')) {
    try {
      const V = await import('./verify.js');
      const mode = V.MODE();
      if (mode !== 'off') {
        const Mem = await import('./memory.js');
        const convo = kind === 'Payment chase' ? await Mem.readBrandTranscript(deal, 16000).catch(() => '') : await Mem.readTranscript(deal.id, 10000).catch(() => '');
        if (kind === 'Payment chase' && !/^Needs you/i.test(why || '')) { const back = Mem.chaseTakenBack(convo, deal.invoiceSent); if (back) why = `Needs you: ${back}, so check whether this is already paid before it goes · ${why || ''}`; }
        // The email greets one brand person but is addressed to another (Manyfast x Chris, Nov 18: "Hi Seungjoo" to
        // jun@, the billing contact, while Seungjoo asked for all content mail): send it To the person it greets
        if (kind === 'Follow-up') { const lw = followUpToLastWriter(body, convo); if (lw && !addrs(toAddr).includes(lw.to)) { cc = [toAddr, cc || deal?.threadCc || ''].filter(Boolean).join(', '); toAddr = lw.to; body = lw.body; } else if (lw) body = lw.body; }
        const greeted = greetedAddress(body, convo);
        if (greeted && !addrs(toAddr).includes(greeted)) { cc = [toAddr, cc || deal?.threadCc || ''].filter(Boolean).join(', '); toAddr = greeted; }
        // Rule 2 (Runway draft To SpeakOn's Cassie, Nov 3; lesson "Reply to the correct person in their own thread",
        // Nov 18): an address that never appears in this deal's conversation, contact or Cc holds the draft for Harsh,
        // whatever mode the second reader runs in
        const stranger = strangerRecipient(toAddr, deal, convo);
        if (stranger && !/^Needs you/i.test(why || '')) why = `Needs you: ${stranger} never wrote in this deal's thread, check the address before sending · ${why || ''}`;
        const v = await V.checkDraftWithReader({ kind, deal, to: toAddr, body, why, convo, attach: attachLabel({ attach, sendFile, files }) });
        // "Wrong person" when the email goes to someone at the brand who is already in this deal (the brand contact or
        // anyone from the brand who wrote in the thread) is not a problem: brands split content and payment between
        // people (Manyfast x Chris, Nov 18: the cut went to Seungjoo, the content contact, and was held because Jun had
        // written last about the invoice). A guess that ends in "but wait" is not a finding either.
        v.problems = dropKnownContactFlags(v.problems, toAddr, deal, convo, body);
        v.problems = dropAttachedFileFlags(v.problems, { attach, sendFile, files });
        v.problems = dropSingleItemFlags(v.problems, kind);
        v.problems = dropApprovalWaitFlags(v.problems, kind, why);
        // Ad codes or links Harsh put in Send With Invoice are his, never "invented" (SpeakOn x Chris, Dec 23)
        if ((kind === 'Invoice' && String(deal?.sendWithInvoice || '').trim()) || (kind === 'Posted links' && deal?.adCodes)) v.problems = v.problems.filter((x) => !/invent\w*\s+(ad codes?|links?|codes?)/i.test(x));
        v.ok = v.ok || !v.problems.length;
        if (!v.ok) {
          const { log } = await import('./briefs.js');
          await log({ event: `Second read flags a ${kind} draft${mode === 'shadow' ? ' (shadow)' : ''}: ${deal.brand} × ${deal.creator || '?'}`.slice(0, 118), outcome: 'Needs approval', email: { messageId: '' }, deal, details: v.problems.join('\n'), cost: v.cost, creator: deal.creator }).catch(() => {});
          // A payment chase always goes (Harsh, Nov 23: "send reminders no matter what"), but never one that the whole
          // conversation contradicts: it is rewritten with what the check found and checked again, and only a rewrite that
          // still doesn't fit waits for Harsh (Runway x Chris, Dec 23: three reminders asked "when will the payment land"
          // while the thread showed Runway had paid to our wrong account and a recall was underway; "go through the whole
          // conversation and then take the decision")
          if (kind === 'Payment chase' && !/^Needs you/i.test(why || '')) {
            const fixed = await rethinkChase({ kind, deal, body, problems: v.problems }).catch(() => null);
            if (fixed?.body) {
              const v2 = await V.checkDraftWithReader({ kind, deal, to: toAddr, body: fixed.body, why, convo, attach: attachLabel({ attach, sendFile, files }) });
              v2.problems = dropApprovalWaitFlags(dropSingleItemFlags(dropAttachedFileFlags(dropKnownContactFlags(v2.problems, toAddr, deal, convo, fixed.body), { attach, sendFile, files }), kind), kind, why);
              if (!v2.problems.length || v2.ok) { body = fixed.body; why = `Rewritten after reading the whole thread (${v.problems.join('; ').slice(0, 300)}) · ${why || ''}`; }
              else why = `Needs you: this reminder doesn't fit the conversation even after a rewrite (${v2.problems.join('; ').slice(0, 300)}) · ${why || ''}`;
            }
          } else if (secondReadHolds(mode) && !/^Needs you/i.test(why || '')) why = `Needs you: second check says ${v.problems.join('; ')} · ${why || ''}`;
        }
      }
    } catch (e) { console.error('draft second read', e.message); }
  }
  // Fixed replies skip the second reader above, so one narrow check asks whether they should go at all: anything in the
  // thread, the deal notes or PM LESSONS that says not now or not to this address holds it as "Needs you" (Harsh, Dec 18,
  // after the billing ask to Upfluence's payment notifier). A payment chase always goes (Nov 23); an error lets it go
  // as before and is logged.
  if (deal?.id && !leadId && kind !== 'Payment chase' && /\[template:[a-z_]+\]/.test(why || '') && !/^Needs you/i.test(why || '')) {
    try {
      const V = await import('./verify.js');
      if (V.MODE() !== 'off') {
        const convo = await (await import('./memory.js')).readTranscript(deal.id, 8000).catch(() => '');
        const g = await V.sendGate({ kind, deal, to: toAddr, body, why, convo });
        if (!g.ok) {
          const { log } = await import('./briefs.js');
          await log({ event: `Send check holds a fixed ${kind}: ${deal.brand} × ${deal.creator || '?'}`.slice(0, 118), outcome: 'Needs approval', email: { messageId: '' }, deal, details: g.reason, cost: g.cost, creator: deal.creator }).catch(() => {});
          why = `Needs you: held before sending, ${g.reason || 'something in the thread says this should not go'} · ${why || ''}`;
        }
      }
    } catch (e) { console.error('send gate', e.message); }
  }
  // A held draft never sends itself (autopilot skips "Needs you"), so it must not still say it will (Atoms x Lindsay, Nov 30)
  if (/^Needs you/i.test(why || '')) why = String(why).replace(/\s*Sends on its own in \d+ min unless you reject it\.?/i, '').trim();
  // Never reply under a bounce notice's subject: use the brand's own subject from the thread, else Brand × Creator
  let replySubject = inThread ? threadSubject(deal.threadSubject) : '';
  if (replySubject && isBounceSubject(replySubject)) {
    const { realThreadSubject } = await import('./gmailfiles.js');
    replySubject = (await realThreadSubject(deal.threadId, (f) => oursAddr((String(f).match(/[\w.+-]+@[\w.-]+\.\w+/) || [''])[0])).catch(() => '')) || `${deal?.brand || ''} × ${deal?.creator || ''}`;
  }
  const finalSubject = replySubject ? 'Re: ' + replySubject : (subject && !isBounceSubject(subject) ? subject : `${deal?.brand || ''} × ${deal?.creator || ''}`);
  const props = {
    Subject: { title: rt(finalSubject) },
    Status: { select: { name: 'Draft' } },
    Kind: { select: { name: kind } },
    To: { rich_text: rt(toAddr) },
    Cc: { rich_text: rt(cleanCc(cc || deal?.threadCc || '', toAddr, sendFrom, deal?.creator)) },
    Body: { rich_text: rtLong(body) },
    Attach: { select: { name: attach } },
    Why: { rich_text: rt(why || '') },
    'Reply To Message ID': { rich_text: rt(deal?.messageRfc || '') },
    'Gmail Thread ID': { rich_text: rt(deal?.threadId || '') },
  };
  if (deal?.id && !leadId) props.Deal = { relation: [{ id: deal.id }] };
  if (stripeInvoice) props['Stripe Invoice'] = { rich_text: rt(stripeInvoice) };
  if (sendFile?.length) props['Send File'] = { files: sendFile };
  if (leadId) props.Lead = { relation: [{ id: leadId }] };
  props['Send From'] = { select: { name: sendFrom || 'noocapcollab' } };
  if (deal?.creator) props.Creator = { select: { name: deal.creator } };
  if (video) props.Video = { url: video };
  if (!costColumn) { costColumn = true; await notion('PATCH', `/data_sources/${OUTBOX_DS}`, { properties: { 'Cost USD': { number: {} }, Context: { rich_text: {} }, 'Brand Files': { files: {} } } }).catch(() => {}); }
  if (context) props.Context = { rich_text: rtLong(String(context).slice(0, 4000)) };
  // Files the brand attached to the email this draft answers (a contract, a brief, an invoice): saved on the draft so
  // they can be downloaded from Approvals. Names without data still show, with a link to open the thread in Gmail.
  const brandFiles = await saveBrandFiles(files);
  if (brandFiles.uploaded.length) props['Brand Files'] = { files: brandFiles.uploaded };
  if (brandFiles.names.length) props.Context = { rich_text: rtLong((context ? String(context).slice(0, 3600) + '\n\n' : '') + 'Attached: ' + brandFiles.names.join(', ')) };
  if (lastWriteCost) { props['Cost USD'] = { number: Math.round(lastWriteCost * 10000) / 10000 }; lastWriteCost = 0; }
  const page = await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: OUTBOX_DS }, properties: props });
  // A quiet draft (tool access, nudges) that a check held as "Needs you" won't send itself, so it reaches Harsh like any
  // other draft (Teamily AI x Brad, Nov 26: the tool-access email was held and sat unseen in Approvals)
  if (notify || /^Needs you/i.test(why || '')) {
    const link = appUrl() ? `\n→ [Review in Approvals](${appUrl()}/#approvals)` : '';
    await discord(`📬 **${deal?.brand || '?'} × ${deal?.creator || '?'} · ${kind.toLowerCase()} email to approve**${why ? '\n• ' + String(why).slice(0, 160) : ''}${to || deal?.brandEmail ? '' : '\n• ⚠️ no brand email on the deal'}${link}`, 'pm');    // and on WhatsApp, with Send / Reject buttons
    try { const W = await import('./whatsapp.js'); await W.alertDraft(page.id); } catch (e) { console.error('WhatsApp draft alert failed', e.message); }
  }
  return { created: true, id: page.id, held: /^Needs you/i.test(why || '') };
}

// Inline images in signatures (logos, icons) are skipped; real documents and media are kept, up to 4 files of 20 MB
async function saveBrandFiles(files) {
  const out = { uploaded: [], names: [] };
  const real = (files || []).filter((a) => a && (a.filename || a.data) && !(/^image\//i.test(a.mimeType || '') && /^(image\d*|outlook|logo|icon|signature)/i.test(a.filename || '') && Number(a.size || 0) < 60000));
  for (const a of real.slice(0, 4)) {
    out.names.push(a.filename || 'file');
    if (!a.data || Buffer.byteLength(String(a.data), 'base64') > 20e6) continue;
    const id = await uploadToNotion(a);
    if (id) out.uploaded.push({ type: 'file_upload', file_upload: { id }, name: String(a.filename || 'file').slice(0, 100) });
  }
  return out;
}

// The video cards whose scripts go with a Script email: the Video card, plus any listed in Context as
// "Script cards: <url> <url>" when several cards of one deal reached Script Approval together (CapCut × Lindsay, Nov 16)
export function scriptCardUrls(d) {
  const extra = (String(d?.context || '').match(/Script cards:([^\n]*)/i)?.[1] || '').match(/https?:\/\/\S+/g) || [];
  const seen = new Set();
  return [d?.video, ...extra].filter(Boolean).filter((u) => { const id = pageIdFromUrl(u); if (!id || seen.has(id)) return false; seen.add(id); return true; });
}

async function scriptPdfs(d, brand, creator) {
  const urls = scriptCardUrls(d);
  if (!urls.length) throw new Error('No video page is linked to attach the script from.');
  const out = [];
  for (const u of urls) out.push(await buildScriptPdf({ pageId: pageIdFromUrl(u), brand, creator }));
  return out.length === 1 ? out[0] : out;
}

// A card that reached Script Approval while its deal's Script email was still waiting joins that email (one email,
// all the PDFs) instead of making a second one (Harsh, Nov 16)
export async function addScriptCards(draftId, urls, body, why) {
  const page = await notion('GET', `/pages/${draftId}`);
  const d = readDraft(page);
  const all = scriptCardUrls({ video: d.video, context: `Script cards: ${[...scriptCardUrls(d), ...urls].join(' ')}` });
  const ctx = String(d.context || '').replace(/Script cards:[^\n]*\n?/i, '').trim();
  const props = { Context: { rich_text: rtLong(`Script cards: ${all.join(' ')}${ctx ? '\n' + ctx : ''}`) } };
  if (body) props.Body = { rich_text: rtLong(noDashes(body)) };
  // keep the "Sends on its own…" note the waiting draft had, so Approvals still says it will go out by itself
  if (why) props.Why = { rich_text: rt(`${why}${(d.why.match(/ Sends on its own[^.]*\./) || [''])[0]}`) };
  await notion('PATCH', `/pages/${draftId}`, { properties: props });
  return all;
}

export async function readDraftById(id) { return readDraft(await notion('GET', `/pages/${id}`)); }

function readDraft(p) {
  const g = (n) => plain(p.properties?.[n]);
  const rel = p.properties?.Deal?.relation || [];
  return {
    id: p.id, url: p.url, subject: g('Subject') || '', status: g('Status'), kind: g('Kind'), to: g('To') || '', cc: g('Cc') || '',
    body: (p.properties?.Body?.rich_text || []).map((t) => t.plain_text).join(''), attach: g('Attach') || 'None', why: g('Why') || '',
    creator: g('Creator'), video: g('Video'), replyTo: g('Reply To Message ID') || '', threadId: g('Gmail Thread ID') || '',
    dealId: rel[0]?.id || null, created: p.created_time, error: g('Error') || '',
    leadId: (p.properties?.Lead?.relation || [])[0]?.id || null, sendFrom: g('Send From') || 'noocapcollab',
    context: (p.properties?.Context?.rich_text || []).map((t) => t.plain_text).join(''),
    stripeInvoice: g('Stripe Invoice') || '',
    // Notion hands out a fresh download link (valid for an hour) on every read
    files: (p.properties?.['Brand Files']?.files || []).map((f) => ({ name: f.name, url: f.file?.url || f.external?.url || '' })).filter((f) => f.url),
    gmail: gmailLink(g('Gmail Thread ID'), g('Send From')),
  };
}

// Opens the thread in the right Gmail account (the one the draft sends from)
function gmailLink(threadId, sendFrom) {
  if (!threadId) return '';
  // Creator inboxes outside Gmail (Lindsay's PrivateEmail) open in their own webmail; no deep link to the thread exists
  if (sendFrom && !/chris|noocap/i.test(sendFrom)) return process.env[`${String(sendFrom).toUpperCase()}_WEBMAIL`] || 'https://privateemail.com/appsuite/';
  const box = /chris/i.test(sendFrom || '') ? (process.env.CHRIS_INBOX || 'collab@chriscordero.net') : (process.env.NOOCAP_INBOX || 'noocapcollab@gmail.com');
  return `https://mail.google.com/mail/?authuser=${encodeURIComponent(box)}#all/${threadId}`;
}

// Keep the header (From/Date) and the newest message, drop the quoted history under it
function latestOnly(text) {
  const lines = String(text || '').split(/\r?\n/);
  const cut = lines.findIndex((l, i) => i > 3 && /^\s*(On .{4,200}wrote:|-{2,}\s*Original Message|From:\s.+|>)/i.test(l));
  return (cut > 0 ? lines.slice(0, cut) : lines).join('\n').trim().slice(0, 3000);
}

export async function listDrafts() {
  const res = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, {
    page_size: 50,
    filter: { or: [{ property: 'Status', select: { equals: 'Draft' } }, { property: 'Status', select: { equals: 'Failed' } }] },
    sorts: [{ timestamp: 'created_time', direction: 'descending' }],
  });
  const drafts = (res.results || []).filter((p) => !p.in_trash).map(readDraft);
  // Brand names for display: each deal or lead page is read once, a few at a time, and the whole step gives up after
  // 20 seconds (a busy Notion must not stop Approvals from loading; the brand then comes from the email itself)
  const guess = (d) => (d.why.match(/^(?:Needs you: )?(.+?) asked:/) || [])[1] || (d.to.split('@')[1] || '').split('.')[0] || 'Brand';
  for (const d of drafts) d.brand = guess(d);
  const ids = [...new Set(drafts.map((d) => d.leadId || d.dealId).filter(Boolean))];
  const pages = new Map();
  const until = Date.now() + 20000;
  for (let i = 0; i < ids.length && Date.now() < until; i += 5) {
    await Promise.all(ids.slice(i, i + 5).map((id) => Promise.race([notion('GET', `/pages/${id}`), new Promise((_, no) => setTimeout(() => no(new Error('slow')), Math.max(1000, until - Date.now())))]).then((p) => pages.set(id, p)).catch(() => {})));
  }
  for (const d of drafts) {
    const pg = pages.get(d.leadId || d.dealId);
    if (!pg) continue;
    if (d.leadId) {
      d.brand = plain(pg.properties?.Brand) || d.brand; d.dealUrl = pg.url;
      // The message this draft answers: the latest email in the thread (stored on the lead), else the lead's summary
      if (!d.context) {
        const thread = (pg.properties?.['Thread Text']?.rich_text || []).map((t) => t.plain_text).join('');
        d.context = thread ? latestOnly(thread) : plain(pg.properties?.Offer) ? 'Summary of the thread: ' + plain(pg.properties?.Offer) : '';
      }
    } else { d.brand = plain(pg.properties?.['Brand Name']) || d.brand; d.dealUrl = pg.url; }
  }
  for (const d of drafts) d.standard = isStandardQuote(d);
  return drafts;
}

export async function saveDraft(id, { subject, body, to, cc }) {
  const props = {};
  if (subject !== undefined) props.Subject = { title: rt(subject) };
  if (body !== undefined) props.Body = { rich_text: rtLong(body) };
  if (to !== undefined) props.To = { rich_text: rt(to) };
  if (cc !== undefined) props.Cc = { rich_text: rt(cc) };
  if (Object.keys(props).length) await notion('PATCH', `/pages/${id}`, { properties: props });
}

export async function rejectDraft(id) {
  await notion('PATCH', `/pages/${id}`, { properties: { Status: { select: { name: 'Rejected' } } } });
  // Rejecting a follow-up to a lead means "stop chasing this one": otherwise the next run would draft it again.
  // A reply from the brand still reopens the conversation as normal.
  try {
    const d = readDraft(await notion('GET', `/pages/${id}`));
    if (d.kind === 'Invoice' && d.stripeInvoice && d.dealId) {
      const { discardDraftInvoice } = await import('./invoicing.js');
      await discardDraftInvoice(d.dealId, d.stripeInvoice).catch(() => {});
    }
    if (d.kind === 'Lead follow-up' && d.leadId) {
      await notion('PATCH', `/pages/${d.leadId}`, { properties: { 'Follow-ups': { number: 3 }, 'Next Step': { rich_text: rt('Follow-ups stopped: Harsh rejected the follow-up') } } });
    }
  } catch { /* the draft is rejected either way */ }
}

// A file Harsh sent (WhatsApp) to go out with this email, saved on the draft's Send File column
async function sentFileAttachment(draftPage) {
  const f = (draftPage.properties?.['Send File']?.files || [])[0];
  if (!f) throw new Error('The file to send is missing from this email (Send File). Send it again.');
  const res = await fetch(f.file?.url || f.external?.url);
  if (!res.ok) throw new Error('Could not download the file from Notion.');
  return { filename: f.name || 'file.pdf', mimeType: res.headers.get('content-type') || 'application/pdf', data: Buffer.from(await res.arrayBuffer()).toString('base64') };
}

// Every file on the draft's Send File column, none is fine
export async function sentFilesAll(draftPage, fetchImpl = fetch) {
  const out = [];
  for (const f of draftPage?.properties?.['Send File']?.files || []) {
    const res = await fetchImpl(f.file?.url || f.external?.url);
    if (!res.ok) throw new Error(`Could not download ${f.name || 'a file'} from Notion.`);
    out.push({ filename: f.name || 'file.pdf', mimeType: res.headers.get('content-type') || 'application/pdf', data: Buffer.from(await res.arrayBuffer()).toString('base64') });
  }
  return out;
}

async function invoiceAttachment(dealPage) {
  const files = dealPage.properties?.['Invoice File']?.files || [];
  const f = files[0];
  if (!f) throw new Error('The deal has no Invoice File to attach.');
  const url = f.file?.url || f.external?.url;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not download the invoice file from Notion.');
  const buf = Buffer.from(await res.arrayBuffer());
  return { filename: f.name || 'Invoice.pdf', mimeType: res.headers.get('content-type') || 'application/pdf', data: buf.toString('base64') };
}

// Links clickable in already-escaped text. A full stop, comma or bracket right after a link ends the sentence, not the
// link (Nov 10: "https://f.io/bTfgtvKC." opened a broken Frame.io page for ElevenLabs)
export const linkify = (escaped) => String(escaped).replace(/https?:\/\/[^\s<>"]+/g, (u) => {
  const tail = (u.match(/[.,;:!?)\]'*]+$/) || [''])[0];
  const url = tail ? u.slice(0, -tail.length) : u;
  return `<a href="${url}">${url}</a>${tail}`;
});
const toHtml = (text) => linkify(String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')).replace(/\n/g, '<br>');

// The lead's stored thread (latest email with the earlier ones quoted under it) as a reply quote block
function quoteThread(leadPage) {
  const t = (leadPage?.properties?.['Thread Text']?.rich_text || []).map((x) => x.plain_text || x.text?.content || '').join('');
  const m = t.match(/^From:\s*(.*)\nDate:\s*(.*)\n\n([\s\S]*)$/);
  if (!m || !m[3].trim()) return null;
  const [, from, date, body] = m;
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const head = `On ${date.trim() || 'an earlier date'}, ${from.trim() || 'the brand'} wrote:`;
  const quoted = body.trim().split('\n').map((l) => '> ' + l).join('\n');
  const linked = linkify(esc(body.trim())).replace(/\n/g, '<br>');
  return {
    text: `\n\n${head}\n${quoted}\n`,
    html: `<br><div class="gmail_quote"><div>${esc(head)}</div><blockquote class="gmail_quote" style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex">${linked}</blockquote></div>`,
  };
}

// The earlier emails quoted under our reply, newest first, the way a mail app does when you press Reply. Mail apps
// that don't group conversations (Lindsay's PrivateEmail) only show history that is quoted in the body itself
// (Harsh, Nov 10: the Readdy first-cut email looked like a new email there while Pippit's replies carried the thread).
// lines = the deal's 📨 transcript, oldest first. Up to 4 messages, each body cut at 1,500 characters.
export function quoteHistory(lines = [], { ours = 'Our team', max = 4 } = {}) {
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const msgs = [];
  for (let i = lines.length - 1; i >= 0 && msgs.length < max; i--) {
    const m = String(lines[i]).match(/^📨\s*(\S+)\s*·\s*(.*?)\s*·[^\n]*\n([\s\S]*)$/);
    if (!m || !m[3].trim()) continue;
    const who = /^us\b/i.test(m[2]) ? ours : m[2].replace(/^(brand|creator)\s*\((.*)\)$/i, '$2').replace(/"/g, '').trim();
    // Older records kept HTML line breaks as text (the Nov 9 tool-access emails): show them as real line breaks
    msgs.push({ date: m[1], who, body: m[3].replace(/<br\s*\/?>/gi, '\n').replace(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]'])[.,;:!?)\]']+(?=\s|$)/g, '$1') /* quoted links too: no full stop stuck to them */.replace(/\n{3,}/g, '\n\n').trim().slice(0, 1500) });
  }
  if (!msgs.length) return null;
  let text = '', html = '';
  for (const q of msgs) {
    const head = `On ${q.date}, ${q.who} wrote:`;
    text += `\n\n${head}\n${q.body.split('\n').map((l) => '> ' + l).join('\n')}`;
    html += `<div class="gmail_quote" style="margin-top:14px"><div>${esc(head)}</div><blockquote class="gmail_quote" style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex">${linkify(esc(q.body)).replace(/\n/g, '<br>')}</blockquote></div>`;
  }
  return { text: text + '\n', html: '<br><br>' + html };
}

// Approve = send through n8n, then update the deal
// The exact file that will go with this email (script PDF built from the video page now, or the invoice), for a preview
export async function previewAttachment(id) {
  const d = readDraft(await notion('GET', `/pages/${id}`));
  if (d.stripeInvoice) {
    const [, invId] = d.stripeInvoice.split('|');
    let creator = d.creator;
    let pd = '';
    if (d.dealId) { try { const dp = await notion('GET', `/pages/${d.dealId}`); creator = plain(dp.properties?.Creator) || creator; pd = plain(dp.properties?.['Payment Details']) || ''; } catch { /* use the draft's */ } }
    const I = await import('./invoicing.js');
    // A PDF, so WhatsApp can show it under the draft card (it can't open HTML)
    try { return await I.previewInvoicePdf(creator, invId, { creator, paymentDetails: pd }); } catch (e) { console.error('invoice pdf preview', e.message); }
    const html = await I.previewInvoiceHtml(creator, invId);
    return { filename: 'Invoice preview.html', mimeType: 'text/html; charset=utf-8', data: Buffer.from(html).toString('base64') };
  }
  if (d.attach === 'Script PDF') {
    let brand = d.brand, creator = d.creator;
    if (d.dealId) { try { const dp = await notion('GET', `/pages/${d.dealId}`); brand = plain(dp.properties?.['Brand Name']); creator = plain(dp.properties?.Creator) || creator; } catch { /* use the draft's */ } }
    const pdfs = await scriptPdfs(d, brand, creator);
    // the preview shows the first one; the email carries all of them
    return Array.isArray(pdfs) ? pdfs[0] : pdfs;
  }
  if (d.attach === 'Invoice') {
    if (!d.dealId) throw new Error('No deal linked to this email.');
    const a = await invoiceAttachment(await notion('GET', `/pages/${d.dealId}`));
    if (!a) throw new Error('No invoice file on the deal yet.');
    return a;
  }
  if (d.attach === 'File') return sentFileAttachment(await notion('GET', `/pages/${id}`));
  throw new Error('This email has no attachment.');
}

// The one gate for every email the PM sends ON ITS OWN (follow-ups, fixed replies, cut emails, contracts, link resends,
// lead chases). Harsh's Send button still uses approveAndSend directly. "No filler promises or placeholders" was a lesson
// seen 12 times: the writer was told, the last look flagged it as "Needs you", and auto-send paths still sent some of
// them (CapCut x Chris, Nov 16: "we will publish it right away"). Now a flagged or filler draft never leaves on its own:
// it stays in Approvals as Needs you and Harsh hears about it once.
// The brand address of the person an email greets ("Hi Seungjoo,"), from this deal's conversation: the sender whose
// display name has that name, else the one who signs their emails with it ("Seungjoo (Konan)" from konan@). null if
// none or more than one address fits.
// The first To address that has no link to this deal: not the deal's Brand Email or Thread CC and never seen in its
// conversation. Company domains count as a whole (anyone at the brand); free-mail addresses must match exactly.
// Returns null when the conversation could not be read (nothing to compare with) or every address is known. Pure.
const FREE_MAIL = /^(gmail|googlemail|yahoo|outlook|hotmail|icloud|live|aol|proton|protonmail|me|gmx|zoho)\./i;
export function strangerRecipient(to = '', deal = {}, convo = '') {
  const known = [deal?.brandEmail, deal?.threadCc, convo].join(' ').toLowerCase();
  if (!String(convo || '').trim()) return null;
  const list = String(to || '').match(/[\w.+-]+@[\w.-]+\.\w+/g) || [];
  for (const a of list.map((x) => x.toLowerCase())) {
    if (oursAddr(a)) continue;
    const dom = a.split('@')[1];
    const seen = FREE_MAIL.test(dom) ? known.includes(a) : known.includes('@' + dom) || known.includes('.' + dom);
    if (!seen) return a;
  }
  return null;
}

// A follow-up goes to the brand person who wrote last in the thread (rule 2), unless that email was about money (content
// and payment are often split between people, Manyfast x Chris, Nov 18). HubSpot x Duncan, Dec 10 and again Dec 11
// 18:45 UTC (morning check Dec 12): Piers wrote last on Dec 7 ("I hope to get approval for you today!") and both cut
// nudges greeted Joe and went To Joe. Returns the body re-greeted and the address, or null. Pure.
// Pure. Takes automated no-reply addresses out of To and Cc; To falls back to the deal's Brand Email, then a brand Cc.
export const NO_REPLY_ADDR = /^(?:no-?reply|noreply|donotreply|do-not-reply)(?:\+[^@]*)?@/i;
export function dropNoReply(to = '', cc = '', brandEmail = '') {
  const list = (v) => String(v || '').match(/[\w.+-]+@[\w.-]+\.\w+/g) || [];
  const bad = (a) => NO_REPLY_ADDR.test(a);
  if (!list(to).some(bad) && !list(cc).some(bad)) return { to, cc, changed: false };
  const ccKeep = list(cc).filter((a) => !bad(a));
  let toKeep = list(to).filter((a) => !bad(a));
  if (!toKeep.length) {
    const alt = list(brandEmail).find((a) => !bad(a)) || ccKeep.find((a) => !oursAddr(a));
    if (alt) toKeep = [alt];
  }
  return { to: toKeep.join(', '), cc: ccKeep.filter((a) => !toKeep.includes(a)).join(', '), changed: true };
}
export function followUpToLastWriter(body = '', convo = '') {
  const b = String(body || '');
  const g = b.replace(/<br\s*\/?>/gi, '\n').match(/^\s*(?:hi|hello|hey|dear)\s+([A-Za-z][A-Za-z'-]{1,30})\b/i);
  if (!g || /^(team|there|all|everyone)$/i.test(g[1])) return null;
  const blocks = String(convo || '').split(/\n\n(?=📨 )/).filter((x) => /^📨 [^\n]*· brand \(/.test(x));
  const last = blocks[blocks.length - 1];
  if (!last) return null;
  const head = last.split('\n')[0];
  const display = ((head.match(/· brand \(\\?"?([^"<)\\]*)/) || [])[1] || '').trim();
  const addr = ((head.match(/<?([\w.+-]+@[\w.-]+\.\w+)>?\)/) || [])[1] || '').toLowerCase();
  const first = (display.split(/\s+/)[0] || '').replace(/[^A-Za-z'-]/g, '');
  if (!addr || !first || first.length < 2 || /^(the|team|out|ooo|no|auto)$/i.test(first)) return null;
  if (/\b(?:invoice|payment|billing|paid|remittance|out of (?:the )?office)\b|^📨[^\n]*· OOO\b/i.test(last)) return null;
  if (first.toLowerCase() === g[1].toLowerCase()) return null;
  return { body: b.replace(g[0], g[0].replace(g[1], first)), to: addr };
}
export function greetedAddress(body = '', convo = '') {
  const name = (String(body || '').replace(/<br\s*\/?>/gi, '\n').match(/^\s*(?:hi|hello|hey|dear)\s+([A-Za-z][A-Za-z'-]{1,30})\b/i) || [])[1];
  if (!name || /^(team|there|all|everyone)$/i.test(name)) return null;
  const re = new RegExp(`\\b${name}\\b`, 'i');
  const blocks = String(convo || '').split(/\n\n(?=📨 )/).map((b) => ({ head: b.split('\n')[0], text: b })).filter((b) => /· brand \(/.test(b.head));
  const addrOf = (h) => ((h.match(/<?([\w.+-]+@[\w.-]+\.\w+)>?\)/) || [])[1] || '').toLowerCase();
  const byName = new Set(blocks.filter((b) => re.test((b.head.match(/· brand \(([^<)]*)/) || [])[1] || '')).map((b) => addrOf(b.head)).filter(Boolean));
  if (byName.size === 1) return [...byName][0];
  if (byName.size > 1) return null;
  const bySig = new Set(blocks.filter((b) => re.test(b.text.split('\n').slice(-8).join('\n'))).map((b) => addrOf(b.head)).filter(Boolean));
  return bySig.size === 1 ? [...bySig][0] : null;
}
// Second-reader problems that aren't real: "wrong person" for a brand-side address already on this deal, and guesses the
// reader trailed off on ("but wait")
// The file goes on at send time (Script PDF from the card, Invoice from Stripe, File from Send File), so the draft the
// second reader sees has no attachment yet. It flagged every script email as "says attached but no file is attached"
// and held scripts that should go on their own (Runway AI x Chris and CapCut x Lindsay, Nov 19 21:55 and 22:55 UTC,
// bug hunter). When the email does carry a file, such a flag is dropped. Pure.
export function attachLabel({ attach = 'None', sendFile, files } = {}) {
  const has = (attach && attach !== 'None') || (Array.isArray(sendFile) && sendFile.length > 0);
  return has ? `${attach && attach !== 'None' ? attach : 'File'} (attached automatically when it sends)` : (Array.isArray(files) && files.length ? '' : 'none');
}
// A cut, a script, an invoice or posted links carry one thing: the second reader still held Fotor x Duncan's revised cut
// (Dec 1) for "Does not answer: when can we expect the next version" (the cut IS the next version) and "does not say
// which changes were made". For these kinds those two findings are dropped; real problems (wrong person, wrong link,
// made-up facts) still hold the email.
const ONE_THING = new Set(['Draft video', 'Script', 'Invoice', 'Posted links']);
// A follow-up on a cut or script waiting for the brand's OK is chased every 3 days, also while the brand says it is with
// their team or client (Harsh, Nov 14/16/17). The second reader kept holding these as "they said they'll share it with
// their team", the held draft was retired a day later and a fresh one held again, so nothing ever went (Luma AI x Chris,
// Dec 12-16: Upendra passed the cut to his team and was never chased). Only those "wait for them" findings drop; a wrong
// fact, a wrong person or anything else still holds. Pure.
export function dropApprovalWaitFlags(problems = [], kind = '', why = '') {
  if (kind !== 'Follow-up' || !/Harsh's rule: (once a video is sent for approval|a script, brief or contract the brand owes us)/i.test(String(why || ''))) return problems || [];
  return (problems || []).filter((p) => !/\b(no follow-?up|don'?t (chase|follow)|too (soon|early)|wait(ing)? (for|on) (them|the brand|their)|cannot follow up yet)\b|\b(share|shared|sharing|pass(ed)?|send|sent)\b[^.;]{0,40}\b(with|to) (their|the|his|her|our) (team|client)\b|\b(reviewing|review and approval|internal review|their team|their client)\b[^.;]{0,60}\b(will|'ll|once)\b/i.test(String(p || '')));
}
export function dropSingleItemFlags(problems = [], kind = '') {
  if (!ONE_THING.has(kind)) return problems;
  return problems.filter((p) => !/^\s*does not answer\b/i.test(p) && !/(which|what) (changes|edits|fixes|feedback)\b[^.]{0,60}\b(made|done|applied|addressed|incorporated)|(changes|edits|fixes) (made|done|applied)[^.]{0,40}(not|never) (listed|named|mentioned|specified)|generic\s+["“]?incorporating/i.test(p));
}
export function dropAttachedFileFlags(problems = [], { attach = 'None', sendFile } = {}) {
  const has = (attach && attach !== 'None') || (Array.isArray(sendFile) && sendFile.length > 0);
  if (!has) return problems || [];
  return (problems || []).filter((p) => !/\b(no|not|without|missing|isn'?t|is not|are not|aren'?t)\b[^.;]{0,60}\battach|\battach\w*\b[^.;]{0,60}\b(no|not|missing|without)\b[^.;]{0,30}\b(file|attachment|pdf|script|document)s?\b/i.test(String(p || '')));
}
export function dropKnownContactFlags(problems = [], to = '', deal = {}, convo = '', body = '') {
  const addrs = (String(to || '').toLowerCase().match(/[\w.+-]+@[\w.-]+\.\w+/g) || []);
  const known = new Set([...(String(deal?.brandEmail || '').toLowerCase().match(/[\w.+-]+@[\w.-]+\.\w+/g) || []),
    ...[...String(convo || '').matchAll(/· brand \([^)]*?<?([\w.+-]+@[\w.-]+\.\w+)>?\)/gi)].map((m) => m[1].toLowerCase())]);
  const g = greetedAddress(body, convo);
  const toKnown = addrs.length > 0 && addrs.every((a) => known.has(a)) && (!g || addrs.includes(g));
  return (problems || []).filter((p) => {
    const t = String(p || '');
    if (/\bbut wait\b|\bactually,? (it|this) (may|might) be fine\b/i.test(t)) return false;
    if (toKnown && /wrong (person|recipient|contact)|addressed to\b[^.]*\bbut\b[^.]*\b(latest|last) (message|email)\b/i.test(t)) return false;
    return true;
  });
}
export function autoHoldReason(d) {
  if (/^Needs you/i.test(String(d?.why || ''))) return String(d.why).replace(/^Needs you:\s*/i, '').split(' · ')[0].slice(0, 200) || 'it was flagged for you';
  const c = checkDraft({ body: d?.body || '', creator: d?.creator });
  // A fixed reply from Reply Templates is Harsh's own wording: its timing line ("we'll post it as soon as possible",
  // Harsh, Nov 18) is meant, so only a leftover placeholder holds it
  const fixed = /\[template:|^Loop-in reply/.test(String(d?.why || ''));
  const bad = c.issues.filter((i) => (fixed ? /placeholder/ : /placeholder|promises to send|ignore or disregard|will sign their contract|already published or live|explains why we|already set up|agrees to a date|agrees to a payment method|delivery time/).test(i));
  return bad.length ? bad.join('; ') : null;
}
// A last check before sending refused the email ("Not sent: ..."), so nothing left. Pure: the reason, or null for any
// other error (a send that failed on the way out, or a draft rejected while the send was being prepared).
export function guardRefusal(e) {
  const m = String(e?.message || e || '');
  if (!/^Not sent:\s/.test(m) || /rejected while the send/i.test(m)) return null;
  return m.replace(/^Not sent:\s*/, '').slice(0, 300);
}
// The send guard's "same scripts never go twice" refusal (the draft is not marked revised)
export const duplicateScriptRefusal = (why) => /^these scripts already went to the brand\b/i.test(String(why || ''));
async function holdForHarsh(id, d, why) {
  await notion('PATCH', `/pages/${id}`, { properties: { Why: { rich_text: rtLong(`Needs you: held from sending on its own, ${why} · ${d.why}`.slice(0, 1900)) } } }).catch(() => {});
  try { const { discord, card } = await import('./briefs.js'); await discord(`✋ ` + card(`Held an email instead of sending it: ${String(d.subject || '').slice(0, 90)}`, [`Why: ${why}`, 'It is waiting in Approvals: fix it and send, or reject it'], d.url, 'Open the email'), 'pm'); } catch { /* the hold itself is what matters */ }
  return { held: true, why };
}
export async function autoSend(id) {
  const d = await readDraftById(id);
  const why = autoHoldReason(d);
  if (!why) {
    // Bug hunter Nov 23 (Dreamina x Chris, Runway AI x Chris): the send guard refused two script drafts ("these scripts
    // already went to the brand") on every heartbeat for hours, while Approvals still said "Sends on its own in 30 min"
    // and Harsh had been told the script was going. A refusal now holds the draft for Harsh once, like any other hold.
    try { return await approveAndSend(id); } catch (e) {
      const stop = guardRefusal(e);
      if (!stop) throw e;
      // System check, Nov 27 (Dreamina x Chris): a script that is not marked revised and whose cards already went to
      // the brand is a duplicate, so it is retired at once instead of waiting in Approvals as "Needs you" for a day
      if (duplicateScriptRefusal(stop) || /^Stripe shows this invoice is already paid/.test(stop)) { await notion('PATCH', `/pages/${id}`, { properties: { Status: { select: { name: 'Rejected' } }, Error: { rich_text: rt(`Retired: ${stop}`.slice(0, 1900)) } } }).catch(() => {}); return { retired: true, why: stop }; }
      return holdForHarsh(id, d, stop);
    }
  }
  if (/^Needs you/i.test(d.why)) return { held: true, why }; // already waiting for Harsh, already told
  return holdForHarsh(id, d, why);
}

// One send per draft (Luma x Chris, Nov 19: Harsh tapped Send in Approvals while Claude called sendoutbox on the same
// draft, both passed the "is it still a Draft" check and the brand got the email twice). A send first writes its own
// claim into Error, waits a moment and reads it back: only the send whose claim is still there goes ahead, and any
// other send that starts while a fresh claim stands is refused.
const CLAIM_RE = /^Sending now · (\w+) · (\d+)/;
const CLAIM_TTL = 3 * 60 * 1000;
export function sendClaimState(error, token, now = Date.now()) {
  const m = CLAIM_RE.exec(String(error || ''));
  if (!m || now - Number(m[2]) >= CLAIM_TTL) return 'free';
  return token && m[1] === token ? 'mine' : 'taken';
}
export function claimText(token, now = Date.now()) { return `Sending now · ${token} · ${now}`; }
const ALREADY = 'This email is already being sent, so it was not sent a second time.';

export async function approveAndSend(id, edits = {}) {
  const first = readDraft(await notion('GET', `/pages/${id}`));
  if (first.status !== 'Draft' && first.status !== 'Failed') throw new Error(`This email is already ${first.status}.`);
  if (sendClaimState(first.error) === 'taken') throw new Error(ALREADY);
  const token = Math.random().toString(36).slice(2, 10);
  await notion('PATCH', `/pages/${id}`, { properties: { Error: { rich_text: rt(claimText(token)) } } });
  await new Promise((r) => setTimeout(r, 2000));
  const back = readDraft(await notion('GET', `/pages/${id}`));
  if (back.status === 'Sent' || sendClaimState(back.error, token) !== 'mine') throw new Error(ALREADY);
  try {
    return await sendClaimed(id, edits);
  } catch (e) {
    // a check stopped it before anything left: give the claim back so the next Send can go
    try { const now = readDraft(await notion('GET', `/pages/${id}`)); if (sendClaimState(now.error, token) === 'mine') await notion('PATCH', `/pages/${id}`, { properties: { Error: { rich_text: [] } } }); } catch { /* the claim runs out in 3 minutes anyway */ }
    throw e;
  }
}

async function sendClaimed(id, edits = {}) {
  await saveDraft(id, edits);
  const page = await notion('GET', `/pages/${id}`);
  const d = readDraft(page);
  if (d.status !== 'Draft' && d.status !== 'Failed') throw new Error(`This email is already ${d.status}.`);
  if (!/@/.test(d.to)) throw new Error('Add the brand\'s email address in To before sending.');
  if ((d.to.match(/[\w.+-]+@[\w.-]+\.\w+/g) || []).every(oursAddr)) throw new Error('To is our own team\'s address, not the brand. Put the brand\'s email in To before sending.');
  // Gmail rejects the whole email ("Bad request") if one address is broken, so name the bad one instead
  const bad = [['To', d.to], ['Cc', d.cc]].flatMap(([f, v]) => String(v || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean)
    .filter((a) => !/^(?:[^<>@]*<)?[^<>@\s]+@[^<>@\s]+\.[a-z]{2,}>?$/i.test(a)).map((a) => `${f}: ${a}`));
  if (bad.length) throw new Error(`This address looks broken, fix it and send again (${bad.join(' · ')})`);
  // Last check before anything leaves: never send an email that is out of date or contradicts what we already told the brand
  // Money emails greet only someone who signed one of the brand's emails, else "Hi there," (Natalia was greeted as
  // "Pavinder", a name from old PM records, Nov 14)
  if (['Invoice', 'Payment chase', 'Billing details'].includes(d.kind) && d.dealId) {
    try {
      const { fixGreeting } = await import('./invoiceguard.js');
      const convo = await (await import('./memory.js')).readTranscript(d.dealId, 60000);
      const g = fixGreeting(d.body, convo, d.to);
      if (g.changed) { d.body = g.body; console.log('greeting fixed', id, g.was); await notion('PATCH', `/pages/${id}`, { properties: { Body: { rich_text: rtLong(d.body) } } }).catch(() => {}); }
    } catch (e) { console.error('greeting check', e.message); }
  }
  // Stripe has the last word: a payment reminder never leaves once the invoice is paid (Runway x Chris, Dec 28)
  if (d.kind === 'Payment chase' && d.dealId) {
    const dp = await notion('GET', `/pages/${d.dealId}`).catch(() => null);
    const I = await import('./invoicing.js');
    if (dp && await I.chasePaidInStripe({ creator: plain(dp.properties?.Creator), stripeInvoices: plain(dp.properties?.['Stripe Invoices']) }).catch(() => false)) throw new Error('Not sent: Stripe shows this invoice is already paid');
    // ...nor after the brand sent proof while the reminder sat in its 30-minute hold (Harsh, Dec 31)
    const { proofSentFor } = await import('./heartbeat.js');
    if (dp && proofSentFor({ agentNotes: plain(dp.properties?.['Agent Notes']), invoiceSent: plain(dp.properties?.['Invoice Sent Date']) })) throw new Error('Not sent: the brand already sent payment proof for this invoice');
  }
  const stop = await sendGuard(d, page);
  if (stop) throw new Error(stop);
  const MB = await import('./mailbox.js');
  // A creator inbox the PM reaches over IMAP/SMTP itself (Lindsay's), else Gmail through n8n (Chris's, noocapcollab)
  const own = d.sendFrom && d.sendFrom !== 'noocapcollab' && d.sendFrom !== 'Chris' ? d.sendFrom : null;
  if (own && !MB.hasMailbox(own)) throw new Error(`${own.toUpperCase()}_EMAIL_USER and ${own.toUpperCase()}_EMAIL_PASS are not set in Vercel (${own}'s inbox).`);
  const chris = d.sendFrom === 'Chris' || !!own;
  const hook = own ? 'smtp' : d.sendFrom === 'Chris' ? process.env.N8N_SEND_WEBHOOK_CHRIS : process.env.N8N_SEND_WEBHOOK;
  if (!hook) throw new Error(d.sendFrom === 'Chris' ? 'N8N_SEND_WEBHOOK_CHRIS is not set in Vercel (the send workflow for Chris\'s inbox).' : 'N8N_SEND_WEBHOOK is not set in Vercel.');
  const dealPage = d.dealId ? await notion('GET', `/pages/${d.dealId}`) : null;
  const deal = dealPage ? { id: dealPage.id, brand: plain(dealPage.properties?.['Brand Name']), creator: plain(dealPage.properties?.Creator), stage: plain(dealPage.properties?.['Deal Stage']), followUps: Number(plain(dealPage.properties?.['Follow-ups Sent']) || 0), invoiceDue: plain(dealPage.properties?.['Invoice Due Date']), threadId: plain(dealPage.properties?.['Thread ID']), messageRfc: plain(dealPage.properties?.['Message ID']), threadCc: plain(dealPage.properties?.['Thread CC']), threadSubject: plain(dealPage.properties?.['Thread Subject']) } : null;

  let attachment = null;
  if (d.attach === 'Script PDF') {
    attachment = await scriptPdfs(d, deal?.brand, deal?.creator);
  } else if (d.attach === 'Invoice') {
    attachment = await invoiceAttachment(dealPage);
  } else if (d.attach === 'File') {
    attachment = await sentFileAttachment(page);
  } else if ((page.properties?.['Send File']?.files || []).length && !String(d.stripeInvoice || '').trim()) {
    // a file on Send File always goes out, even when Attach was left on None (CapCut x Chris, Dec 3: the revised invoice
    // PDF was on Send File, Attach said None, and the email went to Mia without it)
    attachment = await sentFileAttachment(page);
  }
  // An invoice the PM drafted in the creator's Stripe: finalize it now and put its pay link and PDF in the email
  let stripePart = null;
  if (d.stripeInvoice) {
    const [part, invId, payBy] = d.stripeInvoice.split('|');
    const I = await import('./invoicing.js');
    const fin = await I.finalizeForSend(deal?.creator || d.creator, invId);
    if (!fin.link) throw new Error('Stripe did not return a pay link for this invoice');
    // "bank": paid by transfer with the details written in the email, so no pay link goes in (Nov 16)
    if (payBy === 'bank') d.body = String(d.body).split('{{invoice_link}}').join('').replace(/\n*You can pay here:\s*$/i, '');
    else {
      d.body = String(d.body).split('{{invoice_link}}').join(fin.link);
      if (!d.body.includes(fin.link)) d.body += `\n\nYou can pay here: ${fin.link}`;
    }
    if (fin.pdf) attachment = fin.pdf;
    // Files Harsh put on the draft's Send File (a W-9 the brand asked for, Nov 30) go out beside the invoice PDF
    const extra = await sentFilesAll(page);
    if (extra.length) attachment = [...(attachment ? [attachment] : []), ...extra];
    stripePart = { part, invId, amount: fin.amount };
  }

  // The last check every email passes (lib/preflight.js): thread, subject, CC and body put right, or the email waits
  {
    const { preflight } = await import('./preflight.js');
    const pf = preflight(d, deal, { cleanCc, ownAddress: own ? '' : 'noocapcollab@gmail.com' });
    if (pf.hold.length) throw new Error(`Not sent: ${pf.hold.join('; ')}.`);
    Object.assign(d, pf.draft);
    if (pf.fixed.length) { console.log('preflight', id, pf.fixed.join('; ')); try { await notion('PATCH', `/pages/${id}`, { properties: { Subject: { title: [{ type: 'text', text: { content: String(d.subject || '').slice(0, 1900) } }] }, Cc: { rich_text: [{ type: 'text', text: { content: String(d.cc || '').slice(0, 1900) } }] }, 'Reply To Message ID': { rich_text: [{ type: 'text', text: { content: String(d.replyTo || '').slice(0, 1900) } }] }, 'Gmail Thread ID': { rich_text: [{ type: 'text', text: { content: String(d.threadId || '').slice(0, 1900) } }] } } }); } catch { /* the send goes ahead with the fixes */ } }
  }
  // Old deals may hold a Message-ID in Thread ID; only a Gmail thread id (hex) can be passed as threadId
  const gmailThread = /^[0-9a-f]{10,}$/i.test(d.threadId) ? d.threadId : '';
  const inReplyTo = d.replyTo || (/@/.test(d.threadId) ? d.threadId : '');
  // A chaser never starts a new email thread: with no brand email to reply to it would land as a fresh email under a
  // made-up subject, away from the brand's own thread (Bluehost × Chris, Nov 2: "Bluehost × Chris - contract and brief")
  if (!inReplyTo && !d.threadId && ['Follow-up', 'Payment chase', 'Tool access'].includes(d.kind)) throw new Error(`Not sent: this ${d.kind} has no brand email thread to reply in. Set the deal's Message ID from the brand's email first.`);
  // Chris's replies carry the earlier thread underneath, like a normal Gmail reply, so anyone copied in
  // (noocapcollab) sees the brand's brief and links even when they were sent before we joined the thread
  // HTML line breaks typed into a body (the tool-access emails, Nov 9-10) went out as literal "<br />" text: make them real line breaks
  d.body = String(d.body || '').replace(/<br\s*\/?>/gi, '\n');
  d.body = noDashes(d.body);
  // An email from a creator's own inbox is always signed by that creator's team (a Lindsay email never says "Chris's Team")
  d.body = fixSignature(d.body, d.sendFrom);
  let text = d.body, html = toHtml(d.body);
  if (chris && d.leadId) {
    try {
      const q = quoteThread(await notion('GET', `/pages/${d.leadId}`));
      if (q) { text += q.text; html += q.html; }
    } catch { /* send without the quote rather than fail */ }
  }
  // Every reply carries the earlier conversation underneath, so it reads as one thread in every inbox
  else if (inReplyTo && d.dealId) {
    try {
      const { pageLines } = await import('./memory.js');
      const q = quoteHistory(await pageLines(d.dealId), { ours: `${deal?.creator || d.creator || 'Our'}'s Team`.replace(/^Our's/, 'Our') });
      if (q) { text += q.text; html += q.html; }
    } catch { /* send without the quote rather than fail */ }
  }
  const references = inReplyTo ? await threadReferences({ dealId: d.dealId, leadId: d.leadId, threadId: gmailThread }).catch(() => []) : [];
  const raw = buildMime({ to: d.to, cc: d.cc, subject: d.subject, text, html, inReplyTo, references, attachment, from: own ? MB.mailboxFrom(own) : undefined });
  // Last look before it leaves: a Reject tapped while this send was being prepared wins (Tripo x Lindsay, Nov 18: Send
  // and Reject tapped seconds apart, the Reject said "Nothing was sent" and the email went anyway)
  try { const now = readDraft(await notion('GET', `/pages/${id}`)); if (now.status === 'Rejected') throw new Error('REJECTED_DURING_SEND'); } catch (e) { if (e.message === 'REJECTED_DURING_SEND') throw new Error('Not sent: it was rejected while the send was being prepared.'); }
  const res = own ? await MB.sendFromMailbox(own, { raw, to: d.to, cc: d.cc }).then(() => ({ ok: true, status: 200, json: async () => ({ ok: true }) })).catch((e) => ({ ok: false, status: 500, json: async () => ({ ok: false, error: String(e.message || e).slice(0, 200) }) })) : await fetch(hook, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-hook-secret': process.env.PM_HOOK_SECRET || '' },
    // lookup = the brand message we reply to; n8n uses it to find the Gmail thread when we don't know the thread id yet
    body: JSON.stringify({ raw, ...(gmailThread ? { threadId: gmailThread } : {}), ...(inReplyTo ? { lookup: inReplyTo } : {}), subject: d.subject || '', to: d.to || '' }), // subject + to: n8n finds the thread by them when the brand's message isn't in this inbox
  });
  let result = {};
  try { result = await res.json(); } catch { /* n8n may return empty */ }
  if (!res.ok || result.ok === false) {
    const err = result.error || `n8n returned ${res.status}`;
    await notion('PATCH', `/pages/${id}`, { properties: { Status: { select: { name: 'Failed' } }, Error: { rich_text: rt(err) } } });
    throw new Error(err);
  }
  await notion('PATCH', `/pages/${id}`, { properties: { Status: { select: { name: 'Sent' } }, 'Sent At': { date: { start: new Date().toISOString() } }, Error: { rich_text: [] } } });
  // Which version of each script went: "fp2 <card>=<fingerprint>" lines on the row (see scriptFingerprint; "fp2" since
  // Nov 29, when brand-notes toggles left the fingerprint; older rows carry "fp")
  if (d.kind === 'Script') {
    try {
      const { scriptFingerprint } = await import('./pdf.js');
      const marks = [];
      for (const u of [...new Set(scriptCardUrls(d).map(pageIdOf).filter(Boolean))].slice(0, 6)) { const f = await scriptFingerprint(u).catch(() => null); if (f) marks.push(`fp2 ${hexOf(u)}=${f}`); }
      if (marks.length) { const prev = (page.properties?.Context?.rich_text || []).map((t) => t.plain_text).join(''); await notion('PATCH', `/pages/${id}`, { properties: { Context: { rich_text: rtLong(`${prev}${prev ? '\n' : ''}${marks.join('\n')}`) } } }); }
    } catch (e) { console.error('script fingerprint', e.message); }
  }
  if (stripePart && d.dealId) { try { const I = await import('./invoicing.js'); await I.markPartSent(d.dealId, stripePart.invId); } catch (e) { console.error('stripe part mark failed', e.message); } }

  if (d.leadId) {
    try { const { afterLeadSend } = await import('./leads.js'); await afterLeadSend(d); } catch (e) { console.error('lead update after send failed', e.message); }
  }
  if (deal) {
    const schema = await schemaOf(DS.deals);
    const p = {};
    setIf(schema, p, 'Last Our Reply', istStamp());
    // Only a deal with no thread yet takes the sent email's thread: a send that landed in another thread must not
    // repoint the deal away from the brand's (Bluehost × Chris, Nov 2)
    if (result.threadId && !deal.threadId) setIf(schema, p, 'Thread ID', result.threadId);
    switch (d.kind) {
      case 'Script':
        if (stageBefore(deal.stage, 'Script Sent')) setIf(schema, p, 'Deal Stage', 'Script Sent');
        setIf(schema, p, 'Script Sent Date', todayIST());
        // and the card shows it: Script to Brand (Harsh, Nov 24)
        try { const { stampScriptToBrand } = await import('./intake.js'); await stampScriptToBrand(d.video || deal.linkedVideo, todayIST()); } catch { /* the deal stamp is what counts */ }
        setIf(schema, p, 'Follow-ups Sent', 0);
        setIf(schema, p, 'Next Action', 'Waiting for the brand to approve the script');
        setIf(schema, p, 'Next Action Date', addDays(3));
        break;
      case 'Follow-up':
      case 'Payment chase':
        setIf(schema, p, 'Follow-ups Sent', deal.followUps + 1);
        setIf(schema, p, 'Next Action Date', addDays(d.kind === 'Payment chase' ? 7 : 3));
        break;
      case 'Draft video':
        // the EDIT TRACKER / Video Intake row whose link went out moves to With Brand, like a Send to Brand does
        try {
          const { findIntakeRows, moveCardToBrandApproval } = await import('./intake.js');
          const rows = await findIntakeRows(deal).catch(() => []);
          for (const r of rows) if (r.frame && String(d.body || '').includes(r.frame) && /in review|send to brand|with brand/i.test(r.status || '')) {
            if (!/with brand/i.test(r.status || '')) await notion('PATCH', `/pages/${r.id}`, { properties: { Status: { select: { name: 'With Brand' } }, 'Sent To Brand At': { date: { start: new Date().toISOString() } }, 'Brand Send Note': { rich_text: [{ type: 'text', text: { content: `Sent to ${d.to || 'the brand'} from Approvals.` } }] } } }).catch(() => {});
            // and the creator's board card goes to "9- Approval Brand/Creator"
            await moveCardToBrandApproval({ ...r, creator: r.creator || deal.creator });
          }
        } catch { /* the row can be moved by hand */ }
        if (stageBefore(deal.stage, 'Submitted')) setIf(schema, p, 'Deal Stage', 'Submitted');
        setIf(schema, p, 'Delivered Date', todayIST());
        setIf(schema, p, 'Follow-ups Sent', 0);
        setIf(schema, p, 'Next Action', 'Waiting for the brand to review the video');
        setIf(schema, p, 'Next Action Date', addDays(3));
        break;
      case 'Posted links':
        if (stageBefore(deal.stage, 'Posted')) setIf(schema, p, 'Deal Stage', 'Posted');
        setIf(schema, p, 'Links Sent Date', todayIST());
        setIf(schema, p, 'Next Action', linksSentNextAction(deal.stage, plain(dealPage?.properties?.['Paid Date'])));
        break;
      case 'Invoice':
        // The creator's bank or PayPal details sent after the invoice (the brand can't use the pay link): the invoice
        // dates stay as they were, so the payment chase keeps its timing
        if (!stripePart && /payment reference|(bank|paypal|payment) details for the invoice/i.test(d.body || '')) { setIf(schema, p, 'Next Action', 'Waiting for payment (bank/PayPal details sent)'); break; }
        // An upfront invoice goes out before the video is made: the deal keeps its stage
        if (stripePart?.part === 'upfront') { setIf(schema, p, 'Invoice Sent Date', todayIST()); setIf(schema, p, 'Next Action', `Waiting for the upfront payment ($${stripePart.amount})`); break; }
        if (stageBefore(deal.stage, 'Invoiced')) setIf(schema, p, 'Deal Stage', 'Invoiced');
        // A new invoice on a deal that was already paid (a repeat campaign raised from the Invoices page, Harsh Nov 25):
        // the deal is open again, so the payment chase and the Invoices page count it until this one is paid too
        const reopened = !!stripePart && deal.stage === 'Paid';
        if (reopened) { setIf(schema, p, 'Deal Stage', 'Invoiced'); if (schema['Paid Date']) p['Paid Date'] = { date: null }; setIf(schema, p, 'Invoice Due Date', addDays(3)); }
        // The invoice email that also carries the live links counts as the links email, so no separate "Posted links"
        // email is drafted later (Readdy AI x Lindsay, Nov 17: links + invoice went together on Nov 15, Links Sent Date
        // stayed empty and a Posted links draft was written two days later; system check Nov 18)
        if (!plain(dealPage.properties?.['Links Sent Date']) && carriesPostedLinks(d.body, plain(dealPage.properties?.['Posted Links']))) setIf(schema, p, 'Links Sent Date', todayIST());
        if (stripePart) setIf(schema, p, 'Invoice Amount', stripePart.amount);
        setIf(schema, p, 'Invoice Sent Date', todayIST());
        // The brand's own terms set the due date (Emergent x Chris, Nov 26: "Net 15 days of receipt of invoice" was on the
        // deal, but the Stripe default of 3 days was used and the payment was chased on day 3)
        { const termsDue = (await import('./invoicing.js')).dueFromTerms(plain(dealPage.properties?.['Payment Terms']), { invoiceSent: todayIST() });
          if (termsDue) setIf(schema, p, 'Invoice Due Date', termsDue);
          // A due date already past belongs to an earlier invoice on this deal: the new one gets its own (CapCut x Lindsay,
          // Dec 31: the $1,000 for video 3 went out still "due Dec 25" from the paid $2,000, so it would be chased as late)
          else if (!deal.invoiceDue || String(deal.invoiceDue).slice(0, 10) < todayIST()) setIf(schema, p, 'Invoice Due Date', addDays(stripePart ? 3 : 14)); }
        setIf(schema, p, 'Follow-ups Sent', 0);
        setIf(schema, p, 'Next Action', 'Waiting for payment');
        setIf(schema, p, 'Next Action Date', addDays(7));
        try { const { markRevenueInvoiced } = await import('./inbox.js'); await markRevenueInvoiced(deal, { amount: stripePart?.amount || Number(plain(dealPage.properties?.['Invoice Amount'])) || Number(plain(dealPage.properties?.['Final Rate USD'])) || undefined }); } catch { /* revenue row can be ticked by hand */ }
        break;
      default:
        break;
    }
    // The ad codes went out in this email, whatever its kind (lib/adcodes.js)
    { const { codeTokens } = await import('./adcodes.js'); const held = codeTokens(plain(dealPage.properties?.['Ad Codes']) || ''); if (held.length && held.some((c) => String(d.body || '').includes(c)) && schema['Ad Codes Sent Date']) p['Ad Codes Sent Date'] = { date: { start: todayIST() } }; }
    // Any email that asks the brand for its billing details is the billing ask, whatever its Kind, so the heartbeat's
    // Invoices step does not send billing_on_approval on top of it (Tripo 3D x Lindsay, Dec 1: 19:08 and 19:17 UTC)
    { const stamp = billingAskStamp({ kind: d.kind, body: d.body, requested: plain(dealPage.properties?.['Billing Request Sent']), today: todayIST() });
      if (stamp && schema['Billing Request Sent']) p['Billing Request Sent'] = { date: { start: stamp } }; }
    await notion('PATCH', `/pages/${deal.id}`, { properties: p });
  }
  clearCache();
  return { sent: true, kind: d.kind, to: d.to, subject: d.subject, attachment: Array.isArray(attachment) ? attachment.map((a) => a.filename).join(', ') : attachment?.filename || null };
}

// Earlier Message-IDs of the same conversation, oldest first: the brand messages the PM logged in this Gmail thread,
// plus the creator-inbox lead the deal came from (Chris's own thread). Each inbox threads a reply by any ID it knows.
async function threadReferences({ dealId, leadId, threadId }) {
  const ids = [];
  const add = (v) => { for (const m of String(v || '').match(/<[^<>\s]+@[^<>\s]+>/g) || []) if (!ids.includes(m)) ids.push(m); };
  let leads = [];
  if (leadId) leads = [await notion('GET', `/pages/${leadId}`)];
  else if (dealId) {
    const r = await notion('POST', `/data_sources/a63d1576-b2b7-41c0-822e-57d54b224f6d/query`, { page_size: 3, filter: { property: 'Deal', relation: { contains: dealId } } }).catch(() => ({ results: [] }));
    leads = r.results || [];
  }
  for (const lp of leads) add(plain(lp.properties?.['Message ID']));
  if (threadId) {
    const r = await notion('POST', `/data_sources/4215bfda-0191-4e77-a40b-4c2d8b6e0d70/query`, {
      page_size: 15, filter: { property: 'Thread ID', rich_text: { equals: threadId } }, sorts: [{ property: 'Time', direction: 'ascending' }],
    }).catch(() => ({ results: [] }));
    for (const p of r.results || []) add(plain(p.properties?.['Message ID']));
  }
  return ids;
}

// ---------- drafts someone already answered by hand ----------
// When should a draft count as answered? When our side wrote in its Gmail thread after the brand message it answers.
// The brand message time comes from the "Date:" line of the draft's Context, else when the draft was made.
const draftSource = (d) => {
  const ctx = (d.properties?.Context?.rich_text || []).map((t) => t.plain_text).join('');
  const m = ctx.match(/^Date:\s*(.+)$/m);
  const t = m ? Date.parse(m[1].trim()) : NaN;
  return Number.isFinite(t) ? t : Date.parse(d.created_time);
};
const retire = (d) => notion('PATCH', `/pages/${d.id}`, { properties: { Status: { select: { name: 'Rejected' } } } });

// Our reply went out at `at` (ISO) in this thread / on this lead: every waiting draft written for an older message is done
// A new cut supersedes the waiting reply to the brand's feedback ("we'll make that change"): the cut itself is the
// answer, so the older reply drafts on that thread are rejected and only the cut email is left to approve
export async function retireRepliesFor(threadId, keepId) {
  if (!threadId) return 0;
  const r = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 10, filter: { and: [{ property: 'Status', select: { equals: 'Draft' } }, { property: 'Kind', select: { equals: 'Reply' } }, { property: 'Gmail Thread ID', rich_text: { equals: threadId } }] } }).catch(() => ({ results: [] }));
  let n = 0;
  for (const d of r.results || []) if (d.id !== keepId) { await notion('PATCH', `/pages/${d.id}`, { properties: { Status: { select: { name: 'Rejected' } }, Error: { rich_text: rt('Replaced by the new cut email') } } }).catch(() => {}); n++; }
  return n;
}

export async function retireAnswered({ threadId, leadId, at }) {
  const when = Date.parse(at);
  if (!Number.isFinite(when) || (!threadId && !leadId)) return [];
  const or = [];
  if (threadId) or.push({ property: 'Gmail Thread ID', rich_text: { equals: threadId } });
  if (leadId) or.push({ property: 'Lead', relation: { contains: leadId } });
  const r = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 20, filter: { and: [{ property: 'Status', select: { equals: 'Draft' } }, { or }] } }).catch(() => ({ results: [] }));
  const done = [];
  for (const d of r.results || []) {
    if (draftSource(d) >= when) continue; // written for a brand message newer than our reply, still needed
    await retire(d).catch(() => {});
    done.push(plain(d.properties?.Subject) || 'draft');
  }
  if (done.length) clearCache();
  return done;
}

// Safety net on the heartbeat: any waiting draft whose thread has a later email from our side in the Agent Log
// (sent by hand from Gmail, from Chris's inbox, or by the creator's team) leaves Approvals
export async function sweepAnsweredDrafts() {
  const r = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 100, filter: { property: 'Status', select: { equals: 'Draft' } } }).catch(() => ({ results: [] }));
  const done = [];
  for (const d of r.results || []) {
    const th = plain(d.properties?.['Gmail Thread ID']);
    if (!th) continue;
    const after = new Date(draftSource(d) + 1000).toISOString();
    const ours = await notion('POST', `/data_sources/${DS.agentLog}/query`, { page_size: 1, filter: { and: [
      { property: 'Thread ID', rich_text: { equals: th } },
      { property: 'Email Date', date: { on_or_after: after } },
      { or: [
        { property: 'From Side', select: { equals: 'ours' } },
        { property: 'Event', title: { starts_with: 'Our ' } },
        { property: 'Event', title: { starts_with: 'Lead · we replied' } },
      ] },
    ] } }).then((q) => (q.results || []).length > 0).catch(() => false);
    // Not in the Agent Log: look at the Gmail thread itself (a reply from Gmail or the creator's reply all, Dec 7)
    let viaGmail = false;
    if (!ours) {
      try { const G = await import('./gmailfiles.js'); viaGmail = (await G.ourLastInThread(th, (f) => oursAddr((String(f).match(/[\w.+-]+@[\w.-]+\.\w+/) || [''])[0]))) > draftSource(d) + 1000; } catch { /* Gmail unreadable: leave it */ }
    }
    if (!ours && !viaGmail) continue;
    await retire(d).catch(() => {});
    done.push(plain(d.properties?.Subject) || 'draft');
  }
  if (done.length) clearCache();
  return done;
}


// ---------- the last check before sending ----------
// Returns a reason to stop, or null. Catches the mistakes a quick glance in Approvals misses:
// someone on our side already answered this thread, the lead is already agreed (a second closing email or a new price
// would confuse the brand), or the price in the email differs from the one already agreed.
const PRICE_KINDS = ['Quote', 'Counter', 'Close deal', 'Rate hold', 'Lead follow-up'];
// Cards whose scripts already went in a Script email of this deal (last 14 days)
export function scriptsAlreadySent(cardIds, sentRows) {
  const sent = new Map();
  for (const r of sentRows) for (const u of scriptCardUrls(r)) { const id = pageIdOf(u); if (id && !sent.has(id)) sent.set(id, r.sentAt); }
  const ids = cardIds.filter(Boolean);
  return ids.length && ids.every((id) => sent.has(id)) ? sent.get(ids[0]) || 'earlier' : null;
}

// System check Nov 17 night (CapCut BD-46): a reply drafted while the deal said Chris waited in Approvals, Harsh moved the
// deal to Brad, and the draft still signed "Chris's Team" (the same mix-up the brand complained about on Nov 5 and 16).
// The signature must name the deal's creator as it stands when the email leaves.
// Does an email body carry any of the deal's posted links? Pure.
export function carriesPostedLinks(body, postedLinks) {
  const norm = (u) => String(u || '').replace(/\\/g, '').replace(/[)\].,]+$/, '').replace(/\/+$/, '').toLowerCase();
  const text = String(body || '').replace(/\\/g, '').toLowerCase();
  return String(postedLinks || '').match(/https?:\/\/[^\s<>\]\)]+/g)?.some((u) => text.includes(norm(u))) || false;
}
export function signatureMismatch(body, dealCreator) {
  const who = String(dealCreator || '').trim();
  if (!who) return null;
  const text = String(body || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ');
  const m = [...text.matchAll(/\b([A-Z][\w.-]*(?:\s[A-Z][\w.-]*)?)['\u2019]s\s+Team\b/g)].pop();
  if (!m) return null;
  const signed = m[1].trim();
  const a = signed.toLowerCase().split(/\s+/)[0], b = who.toLowerCase().split(/\s+/)[0];
  // Spelling variants of one name (Valeri / Valerie) are the same creator
  return a.startsWith(b) || b.startsWith(a) ? null : signed;
}

async function sendGuard(d, page) {
  // A payment reminder with no ask in it tells the brand nothing (ChatGPT x Duncan, Dec 31: "Thanks for checking on that
  // with the AP team." and the sign-off)
  if (d.kind === 'Payment chase' && !asksSomething(d.body)) return 'Not sent: this payment reminder never asks for the payment. Add the question, or reject it.';
  // Never the same words twice in one thread: Gmail hides a repeat behind "•••" and the brand sees an empty email
  // (PromoCut x Brad, Dec 11: the Dec 10 "passed your notes to our editor" reply went again; lib/repeatguard.js)
  if (d.dealId) {
    try {
      const { repeatsEarlier } = await import('./repeatguard.js');
      const same = repeatsEarlier(d.body, await (await import('./memory.js')).readTranscript(d.dealId, 60000));
      if (same) return `Not sent: word for word the same as our email of ${same.date} in this thread, so Gmail would hide it and the brand would see an empty email. Answer what the brand last asked, or reject this draft.`;
    } catch (e) { console.error('repeat check', e.message); }
  }
  if (d.dealId) {
    const dealPage = await notion('GET', `/pages/${d.dealId}`).catch(() => null);
    const signed = dealPage ? signatureMismatch(d.body, plain(dealPage.properties?.Creator)) : null;
    if (signed) return `Not sent: signed "${signed}'s Team" but this deal is now ${plain(dealPage.properties?.Creator)}'s. Fix the signature (and the Creator) before sending.`;
  }
  // Rule 28: a waiting draft whose own promise names a day that has passed since it was written (KooKo AI x Valeri, Dec 26)
  { const gone = namedDayPassed(d.body, page?.created_time); if (gone) return `Not sent: it promises "${gone.phrase}" (${gone.day}), and that day has passed since this draft was written. Reject it and write the next email from where things stand now (rule 28).`; }
  // Invoice guard: amount, fee, billed-to company, platforms, posted links and payment details checked against what
  // the brand and creator wrote (Harsh, Nov 16). Anything that contradicts them stops the invoice.
  if (d.kind === 'Invoice' && d.dealId) {
    const { openDeals } = await import('./briefs.js');
    const deal = (await openDeals({ withClosed: true }).catch(() => [])).find((x) => x.id.replace(/-/g, '') === String(d.dealId).replace(/-/g, ''));
    if (deal) {
      const I = await import('./invoicing.js');
      const [part, invId] = String(d.stripeInvoice || '').split('|');
      const x = I.readInvoices(deal.stripeInvoices).find((i) => i.id === invId);
      const pct = I.invoiceParts(deal.paymentTerms).find((p) => p.part === part)?.pct || 100;
      const { checkInvoice, blocking } = await import('./invoiceguard.js');
      const stop = blocking((await checkInvoice(deal, { amount: x?.amount, pct: x ? pct : undefined, body: d.body })).problems);
      if (stop.length) return `Not sent: ${stop.map((c) => c.t).join(' · ')}`;
    }
  }
  // 0. The same scripts never go twice (CapCut × Lindsay, Nov 16: scripts 2 and 3 went at 2:44 and again at 3:24).
  //    A revised script is a new version and may go again.
  if (d.kind === 'Script' && d.attach === 'Script PDF' && d.dealId && !/revis|updated script|new version/i.test(`${d.why} ${d.body}`)) {
    const since = new Date(Date.now() - 14 * 864e5).toISOString();
    const r = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 100, filter: { and: [{ property: 'Kind', select: { equals: 'Script' } }, { property: 'Status', select: { equals: 'Sent' } }, { property: 'Sent At', date: { on_or_after: since } }] } }).catch(() => ({ results: [] })); // any deal: the same card's script never goes to two brands either (CapCut × Chris, Nov 16)
    const rows = (r.results || []).filter((p) => p.id !== page.id).map((p) => ({ ...readDraft(p), sentAt: plain(p.properties?.['Sent At']) }));
    const when = scriptsAlreadySent(scriptCardUrls(d).map(pageIdOf), rows);
    if (when) return `Not sent: these scripts already went to the brand (${String(when).slice(0, 16).replace('T', ' ')} UTC). If this is a revised script, say so in Why; otherwise reject this draft.`;
  }
  const body = String(d.body || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ');
  const amounts = [...body.matchAll(/\$\s?(\d[\d,]*)(?:\.\d+)?\s?(k\b)?/gi)].map((m) => Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1)).filter((n) => n >= 100);
  const money = (n) => '$' + Number(n).toLocaleString('en-US');
  // 1. Already answered: our side wrote in this thread after the brand message this draft replies to
  const th = d.threadId || plain(page.properties?.['Gmail Thread ID']);
  if (th) {
    const after = new Date(draftSource(page) + 1000).toISOString();
    const ours = await notion('POST', `/data_sources/${DS.agentLog}/query`, { page_size: 1, filter: { and: [
      { property: 'Thread ID', rich_text: { equals: th } },
      { property: 'Email Date', date: { on_or_after: after } },
      { or: [{ property: 'From Side', select: { equals: 'ours' } }, { property: 'Event', title: { starts_with: 'Our ' } }, { property: 'Event', title: { starts_with: 'Lead · we replied' } }] },
    ] } }).then((q) => (q.results || []).length > 0).catch(() => false);
    if (ours) return 'Not sent: someone on our side already replied in this thread after this draft was written. Open the thread in Gmail to check, then reject this draft.';
  }
  if (!d.leadId) return null;
  const lp = await notion('GET', `/pages/${d.leadId}`).catch(() => null);
  if (!lp) return null;
  const g = (n) => plain(lp.properties?.[n]);
  const agreed = Number(g('Agreed USD') || 0);
  // 2. Already agreed and handed over: no more price talk or closing emails on this lead
  // The brief chase after a handover asks only for the contract and brief, never a price: it is allowed (TapNow, Nov 12)
  const briefChase = d.kind === 'Lead follow-up' && /^Brief chase/i.test(d.why || '') && !amounts.length;
  if (g('Status') === 'Locked' && PRICE_KINDS.includes(d.kind) && !briefChase) return `Not sent: ${g('Brand') || 'this brand'} is already agreed${agreed ? ' at ' + money(agreed) : ''} and handed to noocapcollab, so a ${d.kind.toLowerCase()} email would reopen the price. Reject this draft.`;
  // 3. A price that contradicts the agreed one
  if (agreed && amounts.length && !amounts.includes(agreed)) return `Not sent: this email says ${money(amounts[0])} but the agreed price is ${money(agreed)}. Fix the amount or reject the draft.`;
  // 4. A closing email at a price we never quoted and the brand never offered
  if (d.kind === 'Close deal' && amounts.length) {
    const known = [g('Ask USD'), g('Budget USD'), g('Quoted USD')].map(Number).filter((n) => n > 0);
    if (known.length && !known.includes(amounts[0])) return `Not sent: this closing email says ${money(amounts[0])}, but our last price was ${money(Number(g('Ask USD')) || known[0])}. Check the thread and fix the amount.`;
  }
  return null;
}

// ---------- keeping Approvals short ----------
// First replies to brand pitches (quotes, rate holds, counters) go stale fast: a brand that pitched 5 days ago and
// heard nothing has moved on. Unsent ones older than this leave Approvals as "Expired" (still in Notion).
export const LEAD_EXPIRE_DAYS = 5;
const LEAD_DRAFT_KINDS = ['Quote', 'Rate hold', 'Counter', 'Reply', 'Lead follow-up'];
// Management answers new brands themselves (quotes, rates, counters, replies). On a lead the PM only drafts the
// follow-up nudges. LEADS_DRAFT_KINDS overrides, e.g. "Lead follow-up,Quote" to bring quotes back.
export const LEAD_KINDS_ALLOWED = String(process.env.LEADS_DRAFT_KINDS || 'Lead follow-up').split(',').map((k) => k.trim()).filter(Boolean);
export const leadKindAllowed = (kind) => LEAD_KINDS_ALLOWED.includes(kind);

export async function expireOldLeadDrafts() {
  const before = new Date(Date.now() - LEAD_EXPIRE_DAYS * 864e5).toISOString();
  const r = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 100, filter: { and: [
    { property: 'Status', select: { equals: 'Draft' } },
    { property: 'Lead', relation: { is_not_empty: true } },
  ] } });
  const out = [];
  for (const p of r.results || []) {
    const d = readDraft(p);
    // Any lead reply other than a follow-up is management's to write: it leaves Approvals straight away
    if (d.status === 'Draft' && !leadKindAllowed(d.kind) && d.kind !== 'Draft video') {
      await notion('PATCH', `/pages/${p.id}`, { properties: { Status: { select: { name: 'Expired' } }, Why: { rich_text: rt(`Handled by management: the PM no longer sends quotes or replies to new brands · ${d.why}`.slice(0, 1900)) } } });
      out.push(d.subject.replace(/^(Re:\s*)+/i, '').slice(0, 60));
      continue;
    }
    if (Date.parse(d.created) >= Date.parse(before)) continue;
    if (!LEAD_DRAFT_KINDS.includes(d.kind)) continue;
    await notion('PATCH', `/pages/${p.id}`, { properties: { Status: { select: { name: 'Expired' } }, Why: { rich_text: rt(`Expired: not sent within ${LEAD_EXPIRE_DAYS} days · ${d.why}`.slice(0, 1900)) } } });
    if (d.leadId) await notion('PATCH', `/pages/${d.leadId}`, { properties: { 'Next Step': { rich_text: rt(`Our ${d.kind.toLowerCase()} expired unsent after ${LEAD_EXPIRE_DAYS} days`) } } }).catch(() => {});
    out.push(d.subject.replace(/^(Re:\s*)+/i, '').slice(0, 60));
  }
  return out;
}

// A "standard quote": our normal list price, and the brand asked nothing that needs a person
export function isStandardQuote(d) {
  if (d.kind !== 'Quote' || d.status !== 'Draft' || /^Needs you/i.test(d.why)) return false;
  const price = Number((d.why.match(/\[price:(\d+)\]/) || [])[1] || 0);
  const list = Number(((d.why.match(/list \$([\d,]+)/) || [])[1] || '0').replace(/,/g, ''));
  return price > 0 && price === list && Date.now() - Date.parse(d.created) < LEAD_EXPIRE_DAYS * 864e5;
}

// The one-click "Send all standard quotes": sends them one after another, inside the time Vercel allows
export async function sendStandardQuotes(ids, { budgetMs = 95000 } = {}) {
  const until = Date.now() + budgetMs;
  const sent = [], failed = [], left = [];
  for (const id of ids || []) {
    if (Date.now() > until) { left.push(id); continue; }
    try {
      const d = await readDraftById(id);
      if (!isStandardQuote(d)) { failed.push(`${d.subject}: no longer a standard quote`); continue; }
      await approveAndSend(id);
      sent.push(d.subject.replace(/^(Re:\s*)+/i, '').slice(0, 60));
    } catch (e) { failed.push(String(e.message || e).slice(0, 120)); }
  }
  return { sent, failed, left };
}
