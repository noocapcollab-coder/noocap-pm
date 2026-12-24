// PM · Second reader. Before the PM acts on a brand email (moves a stage, marks paid, moves a card, pings the script
// writer or an editor) or puts a brand email in Approvals, a second AI pass rereads the same email with the deal's full
// conversation and NOOCAP's rulebook, and checks the first reader's decision. It does not redo the work: it only says
// whether the decision is right. When it disagrees, the PM does nothing on its own and asks Harsh instead.
//
// MODE: 'shadow' logs every verdict to the Agent Log and changes nothing (the dry run), 'on' enforces it.
// SECOND_READ in Vercel overrides the default (shadow | on | off).
import { claude, HAIKU, CHECKER, costOf, PRICES } from './claude.js';
import { paymentApprovalOnly } from './paymentwords.js';

export const MODE = () => String(process.env.SECOND_READ || DEFAULT_MODE).toLowerCase();
// 'team': enforced, but only for decisions that would reach the script writer or an editor (a brief, script changes, video
// notes, a work hold). Harsh, Nov 9: worth ~$1-2 a month after a week of wrong team pings (ElevenLabs "on hold",
// Teamily filed as a brief, the Luma fee). Everything else (replies, follow-ups, payments) skips it to keep spend low.
export const DEFAULT_MODE = 'team';

// Every mistake Harsh has pointed out, as rules the second reader checks against (mirror of the Claude Project doc
// claude/harsh-corrections.md; keep the two in step)
export const RULES = `NOOCAP rulebook (each line is a mistake that already happened once):
- "Invoice received", "in our payment queue", "scheduled", "will be paid on <date>", "approved for payment" means NOT paid. Only money actually sent, a receipt, a transfer reference, or Stripe showing it paid counts as payment_confirmed.
- "We've paid" with no receipt or reference is still read as payment_confirmed: the code then checks Stripe or asks the brand for proof before anything is marked paid. Agree with payment_confirmed here; do not call it brand_reply.
- A brand APPROVING the script, even "with feedback" or with their own edited/validated version, and a platform "Next Step: Draft video / waiting on creator submission", is script_approved, never script_changes and never a brief.
- Notes on a script go to the script writer (script_changes); notes on a video/cut go to the editor (video_feedback); neither is a plain reply.
- A brand APPROVING a video or cut ("draft looks great, approved", "go ahead and publish", even while asking for the remaining assets) is video_feedback with video_approved: that moves the EDIT TRACKER row to To Post. It is never just a brand_reply (Upfluence x Duncan, Nov 12).
- A brief for the NEXT reel or a second collaboration is a new video, not an update of the finished one.
- A new brand inside an agency thread is a different deal (CapCut is not Zeely).
- Amounts and rates come from what both sides agreed in the thread; a deal for several reels has one total.
- A reply must go to the brand contact of THIS deal and thread, never to another brand's address.
- An email must answer the brand's LATEST message, not an older one.
- No filler promises ("shortly", "within a few hours", "we'll send it today"), no placeholders like [DATE] or [name], no invented dates, prices, links or facts.
- Never mention a price, rate, fee or payment in anything for the script writer or editors.
- When the brand asks for something only NOOCAP has (ad codes, account email, contract, files), that is a question for Harsh, not a promise email. Reading it as brand_reply with needs_reply / needs_our_info is RIGHT (the code then asks Harsh); agree with it.
- A brand pushing back on price or asking our lowest rate is brand_reply with needs_reply: it waits for Harsh in Approvals and changes nothing on its own. Agree with it.
- A cut email (Draft video) only hands over the cut: a revised cut says it is the revised cut with the brand's changes, never promises the cut later and never asks for billing details. A brand asking US for our billing details is a question for Harsh, never answered by asking for theirs (Polar x Valeri, Nov 10).`;

const EVENTS = ['brief', 'price_agreed', 'script_approved', 'script_changes', 'video_feedback', 'invoice_from_creator', 'payment_confirmed', 'brand_reply', 'not_relevant'];

const VERDICT = {
  name: 'verdict',
  description: 'Your check of the first reader\'s decision.',
  input_schema: {
    type: 'object',
    properties: {
      agree: { type: 'boolean', description: 'True if the first reader\'s decision is right and acting on it is safe' },
      right_event: { type: 'string', enum: EVENTS, description: 'What the email really is' },
      wrong_deal: { type: 'boolean', description: 'True if the email belongs to a different deal/brand than the one picked' },
      reason: { type: 'string', description: 'One plain sentence: why you agree, or exactly what is wrong' },
      note: { type: 'string', description: 'Optional: a small caveat or bookkeeping difference that does NOT make the decision wrong (agree stays true)' },
    },
    required: ['agree', 'right_event', 'reason'],
  },
};

const DRAFT_VERDICT = {
  name: 'draft_verdict',
  description: 'Your check of the drafted email.',
  input_schema: {
    type: 'object',
    properties: {
      ok: { type: 'boolean', description: 'True if this email is right to send as it is' },
      problems: { type: 'array', items: { type: 'string' }, description: 'Each concrete problem, one short line each (wrong person, answers an old message, invented fact, promise, placeholder, repeats something already sent, contradicts the conversation)' },
    },
    required: ['ok', 'problems'],
  },
};

// Which first-reader decisions are worth a second look (the ones that change something or reach a person)
// The decisions that put something in front of the team
export function pingsTeam(x = {}) {
  return ['brief', 'script_changes', 'video_feedback'].includes(x.event) || !!x.on_hold;
}

export function needsSecondRead(x = {}) {
  if (!x || x.event === 'not_relevant') return false;
  if (x.event !== 'brand_reply') return true;
  return !!(x.needs_reply || x.asks_for_invoice || x.needs_our_info || x.we_owe || String(x.feedback || '').trim());
}

// The first reader's decision, in a few lines the second reader can check
export function decisionText(x = {}, deal = {}) {
  const pick = ['event', 'deal_stage', 'amount', 'currency', 'paid_date', 'needs_reply', 'asks_for_invoice', 'needs_our_info', 'info_needed', 'we_owe', 'is_update', 'new_video', 'video_approved'];
  const lines = pick.filter((k) => x[k] !== undefined && x[k] !== null && x[k] !== '').map((k) => `${k}: ${typeof x[k] === 'object' ? JSON.stringify(x[k]) : x[k]}`);
  if (x.feedback) lines.push(`feedback: ${String(x.feedback).slice(0, 600)}`);
  if (x.rule_changed) lines.push(`NOTE: the AI reader did not decide this. A keyword rule changed its decision (${x.rule_changed}). Check the email yourself.`);
  if (x.approved_script) lines.push(`approved_script: ${String(x.approved_script).slice(0, 400)}`);
  if (x.summary?.length) lines.push(`summary: ${x.summary.slice(0, 4).join(' | ')}`);
  return `Deal picked: ${deal.brand || '?'} x ${deal.creator || '?'} (stage ${deal.stage || '?'}${deal.finalRate ? `, rate ${deal.finalRate}` : ''})\n${lines.join('\n')}`;
}

// Reader 2 calling a video approval a plain brand_reply while saying itself that the brand approved the video is a
// disagreement over the label, not the action: the approval is what moves the EDIT TRACKER row to To Post. Holding it
// left Upfluence x Duncan on With Brand after "the first draft looks great, approved!" (Nov 12)
export function labelOnlyApproval(x = {}, v = {}) {
  if (x.event !== 'video_feedback' || !x.video_approved || v.wrongDeal || v.rightEvent !== 'brand_reply') return false;
  const r = String(v.reason || '');
  // Reader 2 saying the PAYMENT or invoice was approved is a real disagreement, not a label quibble: ChatGPT x Duncan,
  // Dec 16, "payment is approved for this week's payment run" was logged as "Second read agrees" and the brand got the
  // video-approved thank-you (system check night)
  if (paymentApprovalOnly(r)) return false;
  return /\bapprov(ed|es|al)\b/i.test(r) && !/\b(not|never|hasn'?t|didn'?t|isn'?t|wasn'?t|no)\b[^.]{0,25}\bapprov/i.test(r);
}

// Same event, same deal, and the only complaint is the deal's paperwork stage or the rate: that never changes what the
// PM does with the email, so it is not a reason to hold it (Manyfast x Duncan, Nov 26: the brand approved the revised cut,
// both readers said video_feedback, and reader 2 objected only to "Paid vs Invoiced" and "$1,500 vs $1,600", so the
// approval sat unhandled and the editor never heard)
export function peripheralOnly(x = {}, v = {}) {
  if (v.wrongDeal || !v.rightEvent || v.rightEvent !== x.event) return false;
  const r = String(v.reason || '');
  const aboutPaperwork = /\b(stage|invoiced|paid|rate|amount|price|fee|\$\s?\d)/i.test(r);
  const aboutAction = /\b(card|to post|to film|ping|editor|writer|reply|email (says|promises)|mark(ed|s)? (as )?paid|money|wrong (person|thread|message))\b/i.test(r);
  return aboutPaperwork && !aboutAction;
}

// The last thing we sent the brand in a deal's transcript: 'script', 'cut' or '' (nothing that says). Messages from the
// brand and our short replies (a UID, a thank-you) are skipped, so it is the last script or cut that went out.
// CapCut x Chris, Dec 8: three videos on one deal, two posted and invoiced, so the deal sat at Invoiced while the third
// video's script was with Mia. Her "revision comments" on the hook line and an on-screen line were read as video_feedback,
// the stage check that turns that into script notes only knew the early stages, the second reader said script_changes,
// and the email was held with "I'm not sure what this email means". The script she was answering went out the day before.
const CUT_SENT = /\b(?:f\.io|frame\.io|vimeo\.com|loom\.com|drive\.google\.com\/file|dropbox\.com)\S*|\.(?:mp4|mov)\b|\b(?:draft|revised|final|edited|updated)\s+(?:video|cut|edit)\b|\bthe (?:revised |new |final )?cut\b/i;
const SCRIPT_SENT = /_script\.pdf|\[attached:[^\]]*script|\bscripts?\b[^.\n]{0,50}\battached|\bhere(?:'s| is| are) the (?:revised |updated |new |first )?(?:scripts?|script draft)|\bscript draft\b|\b(?:revised|updated|new) scripts?\b[^.\n]{0,40}\b(?:for|attached|below)/i;
export function lastSentKind(transcript = '') {
  const entries = String(transcript || '').split(/\n+(?=📨 )/).filter((e) => e.startsWith('📨'));
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    const who = (e.match(/^📨\s*[^·]*·\s*([^·]+)·/) || [])[1] || '';
    if (/^\s*brand\b/i.test(who)) continue;
    const body = e.replace(/\bOn [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}, \d{4}[\s\S]*$/, '');
    if (CUT_SENT.test(body)) return 'cut';
    if (SCRIPT_SENT.test(body)) return 'script';
  }
  return '';
}

// The two readers split only over script notes vs cut notes, on the right deal: what we sent last decides it, so the
// email is acted on instead of held. Pure: returns the event to use, or null when this rule doesn't settle it.
export function scriptCutSplit(x = {}, v = {}, lastSent = '') {
  if (v.wrongDeal || v.agree) return null;
  const pair = new Set([x.event, v.rightEvent]);
  if (pair.size !== 2 || !pair.has('script_changes') || !pair.has('video_feedback')) return null;
  if (lastSent === 'script') return 'script_changes';
  if (lastSent === 'cut') return 'video_feedback';
  return null;
}

// Notes the reader filed as script changes, while the last thing we sent the brand was a cut and the deal is past the
// script, are notes on the cut: they go to the editor (PromoCut x Brad, Dec 9: round 6 of the cut went to Nicole at 08:29
// UTC, the client's "when he gets to translation, can he show which language he picks ... with that he's good to go" came
// at 17:14 and both readers called it script_changes, so the deal said "The script writer revising the script" and the edit row
// never went to Changes; night system check). The mirror of the Dec 8 CapCut x Chris rule. Pure.
const SCRIPT_ONLY = ['Script Sent', 'Brief Received', 'Signed', 'Price Agreed'];
export function cutNotesNotScript(x = {}, stage = '', lastSent = '', text = '') {
  if (x?.event !== 'script_changes' || lastSent !== 'cut') return false;
  if (SCRIPT_ONLY.includes(String(stage || ''))) return false;
  return !/\bscripts?\b/i.test(String(text || ''));
}

// "Please check the feedback here: <link>" / "our comments are below" / "notes attached": the brand points us at notes
// on what we sent, rather than making small talk. Not an approval, and not "feedback coming soon". Pure.
// Fotor x Chris, Dec 9: Marina wrote "Hi please kindly check the feedback here: <Google Doc>" on the cut we had sent; the
// reader called it a plain brand reply ("the same Doc link as Dec 5, just a nudge") and the editor never heard of it.
export function pointsToFeedback(text = '') {
  const t = String(text || '');
  if (!/\b(feedback|revisions?|comments?|notes|changes|edits|suggestions|amendments)\b/i.test(t)) return false;
  if (/\b(approved|looks (?:great|good|perfect)|no (?:further |more )?changes|good to go|all good)\b/i.test(t)) return false;
  if (/\b(?:will|we'?ll|going to|once we|waiting (?:for|on)|still (?:reviewing|with))\b[^.\n]{0,50}\b(?:feedback|comments|notes|changes)\b|\b(?:feedback|comments|notes)\b[^.\n]{0,30}\b(?:soon|shortly|later|asap|tomorrow|next week)\b/i.test(t)) return false;
  // Holo AI x Chris, Dec 22: "the client still hasn't shared feedback" (plus a signature link) is news that the notes are
  // NOT here. It settled a reader split as script_changes over reader 2's 'no notes', logged "Second read agrees", moved
  // the card to 4.8 and pinged the writer (night system check)
  if (/\b(?:hasn'?t|haven'?t|has not|have not|did ?n'?t|didn'?t|not yet|yet to|still no|no)\b[^.\n]{0,40}\b(?:feedback|comments|notes|changes|revisions)\b/i.test(t.replace(/\u2019/g, "'"))) return false;
  // AI Inspo x Duncan, Dec 17: "I'll review everything with our team\nand get back to you ... with any necessary revisions or\nfeedback"
  // is a promise of feedback to come, wrapped over lines and said with "I'll" (afternoon system check)
  const pointer = /https?:\/\/|\battached\b|\bbelow\b|\bhere\s*:/i.test(t);
  // A list item starts after a blank line or a line ending in ':', or there are two of them. A date wrapped onto a new
  // line ("by December\n29. We've received your script") is not a list (AI Inspo x Duncan, Dec 17: it sent the
  // "passed your notes to our writer" ack for an email that held no notes)
  const items = t.match(/^\s*(?:\d+[.)]|[-•*])\s+\S/gm) || [];
  const list = items.length >= 2 || /(?:^|\n\s*\n|:\s*\n)\s*(?:\d+[.)]|[-•*])\s+\S/.test(t);
  if (!pointer && !list) return false;
  const flat = t.replace(/\s+/g, ' ');
  if (!list && /\b(?:i'?ll|i will|we'?ll|we will|will)\s+(?:review|look|check|go over|get back|come back|share|send)\b[^.]{0,120}\b(?:feedback|comments|notes|changes|revisions)\b/i.test(flat) && !/https?:\/\/|\battached\b/i.test(t)) return false;
  return true;
}

// Reader 2 calling a team-pinging read (script notes, cut notes, a brief) a plain brand reply or not relevant is a real
// disagreement, whatever its agree flag says: acting on it pings the writer or editor and sends the brand a "passed your
// notes" ack for notes nobody sent (AI Inspo x Duncan, Dec 17: reader 1 script_changes, reader 2 brand_reply, logged as
// "Second read agrees", and Jessie got "thanks for the new round of notes"; afternoon system check). Pure.
export function teamPingDowngrade(x = {}, v = {}) {
  if (v.wrongDeal || !pingsTeam({ event: x.event })) return false;
  if (!['brand_reply', 'not_relevant'].includes(v.rightEvent)) return false;
  return !labelOnlyApproval(x, v);
}

// The readers split between a plain brand reply and notes on what we sent, and the email points at notes: what we sent
// last (a cut or a script) settles which notes they are. Pure: the event to use, or null.
export function feedbackPointerSplit(x = {}, v = {}, lastSent = '', text = '') {
  if (v.wrongDeal || v.agree) return null;
  const want = lastSent === 'cut' ? 'video_feedback' : lastSent === 'script' ? 'script_changes' : null;
  if (!want || !pointsToFeedback(text)) return null;
  const pair = [x.event, v.rightEvent];
  return pair.includes(want) && pair.every((e) => e === want || e === 'brand_reply') ? want : null;
}

export async function secondRead({ email, x, deal, convo = '', latest = '', strong = false }) {
  const lessons = await (await import('./lessons.js')).lessonsFor(`${email.subject || ''}\n${latest || email.text || ''}\n${x.event}`).catch(() => '');
  const ask = (useStrong) => claude({
    _job: useStrong ? 'checker' : 'second-read',
    model: useStrong ? CHECKER : HAIKU,
    max_tokens: 400,
    system: `${useStrong ? 'This decision ACTS: it approves a video or script, sends notes to the team, or records money. Agree only if the latest message plainly says so in its own words. A brand saying they will review it, will get back to us, or asking for something else "so we can get it approved" has approved nothing.\n\n' : ''}You are the second reader for NOOCAP Media's project manager (an agency that runs sponsored-video deals for creators). Another AI already read a brand email and decided what it means. Your only job is to check that decision against the email, the deal's full conversation and the rulebook. Disagree ONLY when acting on the decision would make the PM do something wrong: the wrong event, the wrong deal, marking paid without real money, moving a stage or card backwards or to the wrong place, pinging the wrong person, answering the wrong message, or promising in an email something only NOOCAP has (ad codes, account details, contracts) instead of asking Harsh. Then say exactly why. Everything else is agree, with any small caveat in note. NOOCAP's deal stages follow paperwork and money, not the video: a deal stays Invoiced once the invoice is out even if the video is not posted yet, so a stage that matches where the deal already is never counts as wrong. Do not disagree over wording of a summary or over what is still owed when the event and the action are right.\n\n${RULES}${lessons ? '\n\n' + lessons : ''}`,
    tools: [VERDICT],
    tool_choice: { type: 'tool', name: 'verdict' },
    messages: [{ role: 'user', content: `${convo ? `Full earlier conversation in this deal (oldest first):\n${convo.slice(-12000)}\n\n` : ''}New email\nFrom: ${email.from || ''}\nDate: ${email.date || ''}\nSubject: ${email.subject || ''}\nLatest message:\n${String(latest || email.text || '').slice(0, 5000)}\n\nFirst reader's decision:\n${decisionText(x, deal)}` }],
  });
  // The stronger model unavailable (wrong id, outage): fall back to the usual reader rather than skip the check
  let usedStrong = strong;
  const out = await ask(strong).catch((e) => { if (!strong) throw e; console.error('checker model', e.message); usedStrong = false; return ask(false); });
  const v = (out.content || []).find((c) => c.type === 'tool_use')?.input || {};
  return { agree: v.agree !== false, rightEvent: v.right_event || x.event, wrongDeal: !!v.wrong_deal, reason: String(v.reason || '').slice(0, 400), note: String(v.note || '').slice(0, 300), cost: costOf(out.usage, usedStrong ? PRICES.sonnet : PRICES.haiku) };
}

// System check, Dec 3 (Weglot x Lindsay): the second reader said the posted-links email and the invoice email "invent
// TikTok and YouTube links" and "mention an invoice link when none is provided", though both links were on the deal's
// Posted Links and {{invoice_link}} is the Stripe pay link the sender fills in at send time. It only saw the stage and
// rate, so it judged real facts as made up. The deal facts it checks against now carry the posted links and invoice.
export function readerDealFacts(deal = {}) {
  const facts = [];
  const links = String(deal.postedLinks || '').replace(/<br\s*\/?>/gi, '\n').replace(/\\_/g, '_').trim();
  if (links) facts.push(`Posted links on the deal: ${links.split(/\s+/).filter(Boolean).join(' ')}`);
  if (deal.invoiceNumber || deal.invoiceAmount) facts.push(`Invoice on the deal: ${[deal.invoiceNumber, deal.invoiceAmount ? '$' + deal.invoiceAmount : ''].filter(Boolean).join(', ')}`);
  facts.push('{{invoice_link}} is not a placeholder: the sender replaces it with the Stripe pay link (or removes it) when the email goes out.');
  return facts.join('\n');
}

export async function checkDraftWithReader({ kind, deal = {}, to, body, why, convo = '', attach = '' }) {
  const lessons = await (await import('./lessons.js')).lessonsFor(`${kind} ${why || ''}\n${body || ''}`, { areas: ['Emails'] }).catch(() => '');
  const out = await claude({
    _job: 'second-read',
    model: HAIKU,
    max_tokens: 300,
    system: `You check emails NOOCAP Media is about to send to brand partners, before a person approves them. Say ok only if the email is right to send as it is. Check: it is addressed to the brand contact of THIS deal (not another brand), it answers the brand's latest message (go through every separate question or request in that message: one the email skips or answers vaguely is a problem, written as \"Does not answer: <their ask>\", unless the email is a kind that only carries one thing, like a cut, a script or an invoice), every fact, date, amount, code and link in it is in the conversation or the deal facts, it promises nothing vague, it has no placeholders, and it does not repeat or contradict what was already sent. Only list real problems.\n\n${RULES}${lessons ? '\n\n' + lessons : ''}`,
    tools: [DRAFT_VERDICT],
    tool_choice: { type: 'tool', name: 'draft_verdict' },
    messages: [{ role: 'user', content: `Deal: ${deal.brand || '?'} x ${deal.creator || '?'} (stage ${deal.stage || '?'}${deal.finalRate ? `, rate ${deal.finalRate}` : ''}, brand contact ${deal.brandEmail || '?'})\nDeal facts:\n${readerDealFacts(deal)}\n${convo ? `Full conversation (oldest first):\n${convo.slice(-10000)}\n\n` : ''}Email kind: ${kind}\n${attach ? `Attachments: ${attach}\n` : ''}Why it was drafted: ${why || ''}\nTo: ${to || ''}\nBody:\n${String(body || '').replace(/<br\s*\/?>/g, '\n').slice(0, 3000)}` }],
  });
  const v = (out.content || []).find((c) => c.type === 'tool_use')?.input || {};
  return { ok: v.ok !== false, problems: (v.problems || []).map(String).filter(Boolean).slice(0, 4), cost: costOf(out.usage) };
}

// Harsh, Dec 18: fixed replies skip the second reader (his wording isn't up for critique), so nothing asked whether they
// should go at all: the billing ask went to Upfluence's payment notifier though Upfluence had said twice that no invoice
// is needed. This asks only that question, never about wording. { ok, reason, cost }.
const SEND_GATE = {
  name: 'send_gate',
  description: 'Whether this fixed reply should go out now.',
  input_schema: {
    type: 'object',
    properties: {
      send: { type: 'boolean', description: 'False only if something in the conversation, deal notes or lessons says this email should not go now, or not to this address' },
      reason: { type: 'string', description: 'When send is false: the one fact that stops it, quoting the message or note it comes from' },
    },
    required: ['send'],
  },
};
export async function sendGate({ kind, deal = {}, to, body, why, convo = '' }) {
  const lessons = await (await import('./lessons.js')).lessonsFor(`${kind} ${why || ''}\n${body || ''}`, { areas: ['Emails', 'Payments'] }).catch(() => '');
  const notes = [['Billing', deal.billing], ['Notes', deal.notes], ['Deal memory', deal.memory], ['Deliverables', deal.deliverables]]
    .filter(([, v]) => String(v || '').trim()).map(([k, v]) => `${k}: ${String(v).slice(0, 1500)}`).join('\n');
  const out = await claude({
    _job: 'send-gate',
    model: HAIKU,
    max_tokens: 250,
    system: `NOOCAP Media is about to send one of its fixed replies to a brand on its own. The wording is fixed and is not yours to judge. Decide only whether it should go now. Stop it (send false) when the conversation, the deal notes or the lessons show it is not needed or not wanted, for example: the brand said no invoice is needed or pays through its own platform, the thing it asks for was already given or already asked, it answers a message that was not from the brand (an automated notice, a platform notification, a bounce), the address is an automated sender, the deal is cancelled or on hold, or the brand asked to wait. Otherwise let it go. Do not stop it for tone, timing words or phrasing.${lessons ? '\n\n' + lessons : ''}`,
    tools: [SEND_GATE],
    tool_choice: { type: 'tool', name: 'send_gate' },
    messages: [{ role: 'user', content: `Deal: ${deal.brand || '?'} x ${deal.creator || '?'} (stage ${deal.stage || '?'}, brand contact ${deal.brandEmail || '?'})\n${notes ? notes + '\n' : ''}${convo ? `Conversation (oldest first):\n${convo.slice(-8000)}\n\n` : ''}Fixed reply: ${kind}\nWhy it is going: ${why || ''}\nTo: ${to || ''}\nBody:\n${String(body || '').slice(0, 1500)}` }],
  });
  const v = (out.content || []).find((c) => c.type === 'tool_use')?.input || {};
  return { ok: v.send !== false, reason: String(v.reason || '').slice(0, 300), cost: costOf(out.usage) };
}
