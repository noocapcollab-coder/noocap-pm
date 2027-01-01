// Leads: brand offers that land in a creator's own collab inbox (e.g. Chris), before the deal is locked
// and noocapcollab is tagged. The PM sorts every email (brand deal / collaboration vs outreach and spam), records
// the leads, and negotiates by the Rate Card and the NOOCAP playbook (see RULES below). Once a price is agreed it asks
// for the brief and adds noocapcollab, and from there the noocapcollab automation takes over.
// The code decides every number; the AI only reads emails and writes the words.
import { notion, plain, clearCache, queryAll } from './notion.js';
import { DS, todayIST, followGap, isWeekend, istStamp } from './tools.js';
import { claude, HAIKU, costOf } from './claude.js';
import { openDeals, log, discord } from './briefs.js';
import { createDraft, writeEmail, OUTBOX_DS, teamSign, retireAnswered, leadKindAllowed } from './outbox.js';
import { threadSubject } from './mime.js';
import { CREATOR_DOMAINS } from './creatordomains.js';
import { brandWalkedAway } from './memory.js';

const rt = (s) => [{ type: 'text', text: { content: String(s ?? '').slice(0, 1900) } }];
const lc = (s) => String(s ?? '').toLowerCase();
const addrOf = (s) => (String(s || '').match(/[\w.+-]+@[\w.-]+\.\w+/) || [])[0] || '';
const normBrand = (s) => lc(s).replace(/\b(ai|inc|llc|ltd|app|the|team|io|hq)\b/g, '').replace(/[^a-z0-9]+/g, '');
const PLATFORMS = ['Instagram', 'TikTok', 'YouTube', 'YouTube Shorts', 'Facebook', 'Newsletter', 'X', 'LinkedIn'];
const RATE_DS = '511a4b57-a935-47a5-8e74-cf026ff57587';
const NOOCAP = 'noocapcollab@gmail.com';
const FLAT_FIRST = String(process.env.FIRST_REPLY_CREATORS || 'Chris').split(',').map((x) => x.trim()).filter(Boolean);
const SIGN = (creator = 'Chris') => teamSign(creator); // "Best,\nChris's Team": no person's name
const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');
const emailISO = (email) => { const t = Date.parse(email.date || ''); return new Date(Number.isFinite(t) ? t : Date.now()).toISOString(); };

// The latest message, without the quoted history under it
function latestText(text) {
  const lines = String(text || '').split(/\r?\n/);
  const cut = lines.findIndex((l) => /^\s*(On .{4,200}wrote:|-{2,}\s*Original Message|From:\s.+|>)/i.test(l));
  return (cut > 0 ? lines.slice(0, cut) : lines).join('\n').trim();
}

const ccOf = (email) => (`${email?.cc || ''}`.match(/[\w.+-]+@[\w.-]+\.\w+/g) || []).filter((a) => !/noocapcollab|chriscordero/i.test(a) && !OUR_DOMAINS.some((d) => a.toLowerCase().endsWith('@' + d))).join(', ');

const BRAND_TALK = /sponsor|paid (collab|partnership|promotion)|campaign|promote (our|my)|our (app|product|tool|brand)|your (rate|rates|pricing|rate card)|budget|brief|ambassador|affiliate/i;

// A cold sender's next bump in the same thread ("RE: News on your audience, Chris"), after the AI already read that
// thread and filed it as outreach or spam, is skipped without paying for a second read (token review, Dec 7: about 8
// outreach reads a day on leads-new, cold sequences bump the same thread). Only when the new message itself still says
// nothing about a sponsorship, a campaign, a rate or a fee, so a pitch that turns into a real offer is read as before.
export function repeatColdThread(email, priorKind) {
  if (!['outreach', 'spam'].includes(priorKind)) return false;
  const latest = `${email.subject || ''} ${latestText(email.text || '')}`;
  if (BRAND_TALK.test(latest) || /\$\s?\d|\b\d[\d,]*\s?(usd|dollars?)\b|\b(rate|rates|pricing|fee|paid|collab|partnership)\b/i.test(latest)) return false;
  return true;
}
async function coldThreadKind(threadId) {
  if (!threadId) return null;
  const r = await notion('POST', `/data_sources/${DS.agentLog}/query`, { page_size: 1, filter: { and: [
    { property: 'Thread ID', rich_text: { equals: String(threadId).slice(0, 1900) } },
    { property: 'Area', select: { equals: 'Inboxes' } },
    { or: [{ property: 'Event', title: { starts_with: 'Lead skipped (outreach)' } }, { property: 'Event', title: { starts_with: 'Lead skipped (spam)' } }] },
  ] } }).catch(() => ({ results: [] }));
  const ev = plain((r.results || [])[0]?.properties?.Event) || '';
  return /\(outreach\)/.test(ev) ? 'outreach' : /\(spam\)/.test(ev) ? 'spam' : null;
}

// Free filter before any AI: system mail, receipts and newsletters that aren't part of a lead thread
export function obviousNoise(email) {
  const from = lc(email.from);
  if (/mailer-daemon|postmaster|no-?reply@(?!.*(collab|partner|brand))|notifications?@|@(accounts\.google|google|youtube|github|notion|stripe|paypal|apple|amazon)\.com/.test(from)) return 'system email';
  const subj = `${email.subject || ''}`;
  // Login alerts ("Login from a new device", garna.io, twice a week) were read by AI only to be skipped (token review, Dec 21)
  if (/receipt|invoice #|your order|verify your|password|security alert|terms of service|(login|log-in|sign-in|signin) from a new device|new (login|sign-in) (to|on|from)/i.test(subj)) return 'receipt or account email';
  if (/@(substack|beehiiv|mailchimp|mail\.beehiiv|convertkit|kit|mailerlite|sendgrid|linkedin|medium|producthunt|skool|circle)\./.test(from) || /newsletter|digest|weekly roundup|webinar/i.test(subj)) return 'newsletter';
  // Bulk mail (has an unsubscribe link) that never mentions a collaboration: skip without paying for AI
  const body = `${email.subject || ''} ${String(email.text || '').slice(0, 4000)}`;
  // Freelancers pitching their own services (editors, thumbnail designers, store builders): about 18 a day reached the AI
  // only to be skipped as "outreach" (token review, Harsh Nov 26). Skipped here unless the email also talks about a
  // sponsorship, a campaign or the creator's rate, so a real brand can't fall through. Dec 21 token review: editors still
  // got through with "Short-form editing idea for ...", "Editing styles for ...", "free thumbnail for ..." (about 10 a week).
  const pitch = /\b(i'?m|i am|we are|we're) an? (freelance |professional |experienced )?(video )?(editor|thumbnail designer|designer|scriptwriter|va\b|virtual assistant)|\b(video )?editing services?\b|\bthumbnail (design|designer|services?)\b|\bfree (sample|test edit|edit|trial edit)\b|\bmy portfolio\b|\bhire me\b|\b(shorts|editing|thumbnails|clips) for [a-z0-9 ]{2,40}\b|\bstore on your own domain\b|\b(short-form |long-form |video )?editing (idea|thought|styles?|help) for\b|\bfree thumbnail\b/i;
  if (pitch.test(body) && !BRAND_TALK.test(body)) return 'service pitch';
  if (/unsubscribe/i.test(email.text || '') && !/collab|sponsor|partnership|partner|paid|promot|campaign|creator|influencer|ambassador|affiliate|rate|budget|feature|review|brief|deal/i.test(body)) return 'bulk mail';
  return null;
}

const LEAD_TOOL = {
  name: 'record_lead',
  description: 'Record what this email means for a creator\'s brand-deal pipeline.',
  input_schema: {
    type: 'object',
    properties: {
      is_lead: { type: 'boolean', description: 'True ONLY if a brand or its agency wants the creator to PROMOTE their product in content (paid, affiliate or gifted). An agency writing on behalf of a brand ("we are working with Wizstar on a campaign") and asking for the creator\'s rate for reels or videos IS a lead, even if it reads like a mass email. False when someone wants to SELL something to the creator or work for them: job applications, freelancers (editors, designers, VAs, scriptwriters), agencies offering growth, editing, ads, SEO, app building or management services, sponsorship marketplaces, courses, tools pitched for the creator to use. Also false for newsletters, receipts and platform notices.' },
      not_lead_kind: { type: ['string', 'null'], enum: ['job_or_service_pitch', 'spam', 'newsletter_or_notice', 'other', null], description: 'When is_lead is false: job_or_service_pitch = outreach from someone applying for work or selling a service/tool to the creator; spam = scams, mass cold blasts, fake "collab" offers that ask the creator to pay, phishing; newsletter_or_notice = newsletters, receipts, platform emails; other = anything else.' },
      type: { type: 'string', enum: ['Paid offer', 'Affiliate', 'Gifted', 'Unclear'], description: 'Paid offer = a flat fee is offered or asked about. Affiliate = commission or revenue share only. Gifted = free product only.' },
      brand: { type: 'string', description: 'The product or company to be promoted, as the brand calls itself. Take it from the subject or signature, not from CC addresses.' },
      stage: { type: 'string', enum: ['new_offer', 'negotiating', 'will_get_back', 'agreed', 'declined', 'other'], description: 'Where the conversation stands after this latest message: new_offer = first outreach; negotiating = price, deliverables or terms being discussed; will_get_back = the brand says they will check internally / get back to us, with no new offer; agreed = both sides have agreed the deal (price and scope confirmed, or contract/brief being sent); declined = one side said no or went with someone else.' },
      offer: { type: 'string', description: 'One line: what the brand wants and what they offer.' },
      budget_usd: { type: ['number', 'null'], description: 'The latest fee on the table in USD (their offer or our counter, whichever is most recent), null if none.' },
      deliverables: { type: ['string', 'null'] },
      platforms: { type: 'array', items: { type: 'string', enum: PLATFORMS } },
      next_step: { type: 'string', description: 'Short: what needs to happen next and by whom, e.g. "Reply with rate for 1 reel" or "Wait for brand to confirm budget".' },
      brand_asked_something: { type: 'boolean', description: 'True if the brand\'s latest message asks the creator side a question or for something.' },
    },
    required: ['is_lead', 'type', 'brand', 'stage', 'offer', 'next_step', 'brand_asked_something'],
  },
};

// The first read of a brand-new email (is this a lead or not?) stays on Claude: a miss loses the brand for good. Emails in
// a lead thread we already have, and our own emails, go to Gemini's free light models (Harsh, Nov 20)
export const leadJob = ({ ours = false, known = false } = {}) => (ours || known ? 'leads' : 'leads-new');
// Contracts found in a creator's own inbox are left alone for now (Harsh, Nov 21); true brings back saving and sharing them
export const CREATOR_INBOX_CONTRACTS = false;
async function readLead(email, creator, ours = false, items = [], known = false) {
  const tool = JSON.parse(JSON.stringify(LEAD_TOOL));
  Object.assign(tool.input_schema.properties, {
    requested: { type: 'array', items: { type: 'object', properties: { item: items.length ? { type: 'string', enum: items } : { type: 'string' }, qty: { type: 'integer' } }, required: ['item', 'qty'] }, description: 'The deliverables the brand wants, mapped to the rate card items. Empty if they have not said.' },
    brand_offer_usd: { type: ['number', 'null'], description: 'A fee the brand proposes in its LATEST message (their budget or counter-offer), in USD. null if they did not name one.' },
    brand_refuses_paid: { type: 'boolean', description: 'True if the brand\'s latest message means there is no fee on offer now: they only do affiliate, gifted or unpaid collaborations, have no budget, offer an unpaid beta, trial, early-access or ambassador programme (product access or feedback only), say there is no content commitment, or say they cannot promise any paid collaboration yet.' },
    brand_accepts_our_price: { type: 'boolean', description: 'True only if the brand\'s latest message clearly and unconditionally agrees to the price we last quoted. False if they still want stats, analytics, screen recordings, answers about usage rights or other terms before deciding, even when the tone is positive.' },
    asks_rate: { type: 'boolean', description: 'True if the brand asks for our rate, pricing or rate card.' },
    other_questions: { type: ['string', 'null'], description: 'Questions or requests the brand puts TO US in the latest message, besides price and deliverables, that need a human answer: usage rights or whitelisting they want, exclusivity, contract or payment terms, dates, audience stats or demographics they ask us to send, an email address they ask for. Write it as what they want from us (e.g. "wants Chris\'s audience analytics and an email for the beta invite"). Do not include things the brand says are still undecided on their side. null if none.' },
  });
  const out = await claude({
    _job: leadJob({ ours, known }),
    model: HAIKU,
    max_tokens: 1400,
    system: `You sort emails in the collab inbox of ${creator}, a content creator represented by NOOCAP Media. Brands and agencies email here about sponsored videos. Be precise and never invent details.${items.length ? ` ${creator}'s rate card items: ${items.join(', ')}.` : ''}`,
    tools: [tool],
    tool_choice: { type: 'tool', name: 'record_lead' },
    messages: [{ role: 'user', content: `Today: ${todayIST()}\n${ours ? `This email was SENT by ${creator}'s side (the NOOCAP team) to the brand. Judge whether the thread is a brand deal, and read the brand, offer and price from it.\n` : ''}From: ${email.from || ''}\nTo: ${email.to || ''}\nCc: ${email.cc || ''}\nDate: ${email.date || ''}\nSubject: ${email.subject || ''}\n\nLatest message:\n${latestText(email.text).slice(0, 3500)}\n\nEarlier in the thread (for context only, cut short):\n${String(email.text || '').slice(latestText(email.text).length, latestText(email.text).length + 1500)}` }],
  });
  const call = (out.content || []).find((c) => c.type === 'tool_use');
  const x = call?.input || { is_lead: false, type: 'Unclear', brand: '', stage: 'other', offer: '', next_step: '', brand_asked_something: false };
  x.brand = cleanLeadBrand(x.brand);
  return { x, usage: out.usage };
}

// The reader sometimes fills the brand with a placeholder ("<UNKNOWN>", "Unknown", "N/A") when the email never names one.
// That placeholder became the lead's title, the Brand Contacts key for the sender and the brand in alerts and replies
// (Dec 2, 18:56 UTC: "Lead added: <UNKNOWN> × Lindsay"; rule 4, no placeholders). An empty brand falls back to the
// thread subject instead.
export function cleanLeadBrand(brand) {
  const b = String(brand || '').trim();
  if (!b) return '';
  const bare = b.replace(/[<>\[\]{}()"'`*_]/g, '').trim();
  if (!bare || /^(unknown|unknown brand|n\/?a|none|null|undefined|not (stated|specified|mentioned|named)|unclear|tbd|brand|the brand)$/i.test(bare)) return '';
  return b;
}

async function findLead(threadId) {
  if (!threadId) return null;
  const r = await notion('POST', `/data_sources/${DS.leads}/query`, { page_size: 1, filter: { property: 'Thread ID', rich_text: { equals: threadId } } });
  return (r.results || [])[0] || null;
}

// Same brand in a new thread (brands often start a fresh email): reuse the open lead instead of making a second one
async function findLeadByBrand(brand, creator) {
  const b = normBrand(brand);
  if (b.length < 3) return null;
  const since = new Date(Date.now() - 60 * 864e5).toISOString();
  const r = await notion('POST', `/data_sources/${DS.leads}/query`, { page_size: 50, filter: { and: [{ property: 'Creator', select: { equals: creator } }, { timestamp: 'last_edited_time', last_edited_time: { on_or_after: since } }] } }).catch(() => ({ results: [] }));
  return (r.results || []).find((p) => { const n = normBrand(plain(p.properties?.Brand)); return n && (n === b || n.includes(b) || b.includes(n)) && !['Lost', 'Not a fit'].includes(plain(p.properties?.Status)); }) || null;
}

async function seen(messageId) {
  if (!messageId) return false;
  const r = await notion('POST', `/data_sources/${DS.agentLog}/query`, { page_size: 1, filter: { and: [{ property: 'Message ID', rich_text: { equals: String(messageId).slice(0, 1900) } }, { property: 'Area', select: { equals: 'Inboxes' } }] } }).catch(() => ({ results: [] }));
  return (r.results || []).length > 0;
}

// Link a locked lead to its Brand Deal once noocapcollab is tagged and the deal exists
// The deal whose brand contact sent this email wins over a brand-name match: "Hyper3D AI 3D Creation Platform / Tripo 3D"
// (Cherish, NoxInfluencer) was linked to Lindsay's other Tripo 3D deal (JEEVMEDIA) by name (system check, Nov 9)
async function matchDeal(brand, creator, from = '') {
  const deals = await openDeals().catch(() => []);
  const byContact = dealByContact(deals, from, creator);
  if (byContact) return byContact;
  const b = normBrand(brand);
  if (b.length < 3) return null;
  return deals.find((d) => d.creator === creator && (normBrand(d.brand).includes(b) || b.includes(normBrand(d.brand)))) || null;
}

// A live deal of this creator whose Brand Email is the sender. Brands that write only to the creator's inbox (no reply
// all) use another Gmail thread id than the deal's, so the thread match alone missed them: Cherish wrote three times on
// Nov 9 that she had not seen the Hyper3D script and wants it sent to the client, and the deal never heard (system check)
// An agency contact pitching ANOTHER product on a new thread is a new deal, never a reply on the old one (OiiOii x Chris,
// Nov 15: Vera at Luminary wrote about Framia Pro in "Instagram Partnership Opportunity – Framia Pro"; the contact match
// put it on the OiiOii deal as "Waiting on us" with Framia's terms; rules 3 and 51, system check). With a subject: the
// match stands when the subject names the deal's brand or is the deal's own thread subject; a fresh pitch subject
// (opportunity, partnership, collab, campaign...) that names neither is left for the lead flow.
// A platform's "your invoice was received and will be paid out within 30 business days" (Faved, creator.co) is news:
// the deal waits on their payout in their own words, nobody is asked (PM LESSONS, system check Dec 3: Weglot x
// Lindsay was set to "Waiting on us"). Returns the sentence that gives the timeline, or ''. An email that also asks
// something is never only a notice. Pure.
export function payoutNotice(text) {
  const t = String(text || '');
  if (/\?/.test(t) || /\b(?:please|could you|can you|kindly)\b[^.\n]{0,60}\b(?:send|share|upload|submit|provide|confirm|fill)\b/i.test(t)) return '';
  if (!/\binvoice\b[^.\n]{0,80}\b(?:received|approved|accepted)\b|\b(?:received|approved|accepted)\b[^.\n]{0,40}\binvoice\b/i.test(t)) return '';
  const s = t.split(/(?<=[.!])\s+|\n+/).find((x) => /\b(?:will be paid(?: out)?|to be paid(?: out)?|paid out|payout)\b[^.\n]{0,60}\b(?:within|in|by|on)\b[^.\n]{0,40}\b(?:\d+|next|end)\b/i.test(x));
  return s ? s.trim().slice(0, 200) : '';
}
// What a deal says when its brand writes only to the creator's inbox
// A reaction alone ("❤️", "🤝", "👍") asks nothing: the deal keeps its Next Action (Luma AI x Chris, Dec 9: Upendra's
// "❤️" on our script-approved ack set "Waiting on us: Luma AI wrote ... ❤️" over "film and edit the video"; night
// system check). nextAction null = leave the deal's Next Action as it is.
// Gmail's own reaction notice ("🙌 Skye Flory reacted via Gmail <link>") is a reaction too, even though it has words
// (Asana x Lindsay, Dec 16 14:48 UTC: it set "Waiting on us" and reached Harsh's Needs-you list though the usage approval
// was already answered; system check Dec 17 morning).
export function creatorInboxNextAction({ brand, creator, at, text }) {
  if (!/[\p{L}\p{N}]/u.test(String(text || ''))) return { needsCheck: false, nextAction: null };
  if (/reacted via Gmail|reacted to your message|已通过 Gmail/i.test(String(text || '').split(/\n\s*On .{6,80}wrote:/)[0])) return { needsCheck: false, nextAction: null };
  // A decline that lands only in the creator's inbox is news for Harsh (rule 94), never a plain "Waiting on us" (system check
  // Jan 1, HighLevel x Lindsay: the inbox copy of Sophia's decline came a minute after our "No worries" reply)
  if (brandWalkedAway(String(text || '').split(/\n\s*On .{6,80}wrote:/)[0])) return { needsCheck: true, nextAction: `Needs you: ${brand} said it won't go ahead (${creator}'s inbox, ${String(at).slice(0, 10)}): "${String(text || '').replace(/\s+/g, ' ').slice(0, 160)}". Win it back or close it; nothing goes to the brand until you decide.` };
  const p = payoutNotice(text);
  if (p) return { needsCheck: false, nextAction: `Waiting on ${brand}'s payout (platform notice in ${creator}'s inbox, ${String(at).slice(0, 10)}): "${p}"` };
  return { needsCheck: true, nextAction: `Waiting on us: ${brand} wrote in ${creator}'s inbox on ${String(at).slice(0, 10)}: "${String(text || '').replace(/\s+/g, ' ').slice(0, 160)}"` };
}
const stripSubj = (s) => String(s || '').replace(/^\s*((re|fwd?|aw)\s*:\s*)+/i, '').trim().toLowerCase();
// A platform's marketing blast from the same address as the deal's contact is never the brand writing on the deal
// (Weglot x Lindsay, Dec 9: Faved's "Cheers to a year of creator magic" year-in-review newsletter from creators@faved.com
// was matched to the Weglot deal by sender, moved Last Brand Reply and set "Waiting on us: Weglot wrote ... 2026 Year in
// Review"; system check Dec 10). Bulk mail = an unsubscribe line, and the subject does not name the deal's brand.
export function bulkMailFor(email = {}, brand = '') {
  const body = `${email.text || ''} ${email.html || ''}`;
  if (!/\bunsubscribe\b|manage your email preferences|email preferences|list-unsubscribe/i.test(body) && !email.listUnsubscribe) return false;
  const b = normBrand(brand);
  return !(b.length >= 3 && normBrand(email.subject || '').includes(b));
}
export function dealByContact(deals, from, creator, subject = '') {
  const a = addrOf(from).toLowerCase();
  if (!a) return null;
  const d = (deals || []).find((x) => !['Lost', 'Paid'].includes(x.stage) && (!creator || !x.creator || x.creator === creator)
    && addrOf(x.brandEmail).toLowerCase() === a) || null;
  if (!d || !subject) return d;
  const s = stripSubj(subject);
  const b = normBrand(d.brand);
  if (b.length >= 3 && normBrand(s).includes(b)) return d;
  if (d.threadSubject && stripSubj(d.threadSubject) === s) return d;
  if (/\b(opportunit|partnership|collab|campaign|sponsor|paid|invit|proposal|promotion)/i.test(s)) return null;
  return d;
}

// Gmail labels n8n puts on the thread in the creator's inbox, one per status (create them once in Gmail)
const OUR_DOMAINS = String(CREATOR_DOMAINS).split(',').map((p) => p.split(':')[0].trim().toLowerCase()).filter(Boolean);
const OUR_SIDE = { test: (from) => { const a = (String(from).match(/[\w.+-]+@([\w.-]+\.\w+)/) || []); return /noocapcollab@/i.test(from) || (!!a[1] && OUR_DOMAINS.some((d) => a[1].toLowerCase() === d || a[1].toLowerCase().endsWith('.' + d))); } };
export const PITCH_LABEL = 'Deals/Outreach & spam';
export const GMAIL_LABEL = { 'New offer': 'Deals/New offer', Negotiating: 'Deals/Negotiating', 'Needs approval': 'Deals/Negotiating', 'Waiting on brand': 'Deals/Waiting on brand', Locked: 'Deals/Closed', 'Affiliate only': 'Deals/Affiliate', Lost: 'Deals/Lost', 'Not a fit': 'Deals/Lost' };
const withLabel = (res) => (res.status && GMAIL_LABEL[res.status] ? { ...res, label: GMAIL_LABEL[res.status] } : res);

const STATUS = { new_offer: 'New offer', negotiating: 'Negotiating', agreed: 'Negotiating', will_get_back: 'Waiting on brand', declined: 'Lost' }; // Locked only when the closing email goes out or noocapcollab is tagged
const newer = (a, b) => !b || Date.parse(a) >= Date.parse(b);

// ---- The conversation, kept on the lead so follow-ups can read it ----
// milda@tryholo.ai -> Milda (skips role inboxes like partnerships@ or hello@)
export const nameFromEmail = (addr) => { const local = String(addr || '').split('@')[0]; const l = local.split(/[._-]/)[0]; if (!/[._-]/.test(local) && l.length > 6) return ''; return /^[a-z]{3,12}$/i.test(l) && !/^(info|hello|hi|team|partner|partners|partnerships|collab|collabs|marketing|brand|brands|creator|creators|influencer|influencers|pr|press|business|contact|support|admin|sales|growth|social|media|hey|mail|office|noreply|no|campaigns?|ads|affiliates?|hezuo\w*|shangwu\w*)$/i.test(l) ? l[0].toUpperCase() + l.slice(1).toLowerCase() : ''; };
// The newest email in the thread (ours or theirs) with the earlier messages quoted under it, up to ~8,000 characters.
const rtLong = (s) => { const t = String(s || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').slice(0, 16000); const out = []; for (let i = 0; i < t.length; i += 1900) out.push({ type: 'text', text: { content: t.slice(i, i + 1900) } }); return out.length ? out : rt(''); };
const threadOf = (page) => (page?.properties?.['Thread Text']?.rich_text || []).map((t) => t.plain_text || t.text?.content || '').join('');
async function saveThread(leadPage, email, at) {
  if (!leadPage?.id || !email?.text) return;
  const had = plain(leadPage.properties?.['Thread At']);
  if (had && Date.parse(had) > Date.parse(at)) return; // keep the newest email
  const props = { 'Thread Text': { rich_text: rtLong(`From: ${email.from || ''}\nDate: ${email.date || ''}\n\n${email.text}`) }, 'Thread At': { date: { start: at } } };
  if (!email.sent) {
    const n = firstName(email.from, plain(leadPage.properties?.Brand)); if (n !== 'there') props['Contact Name'] = { rich_text: rt(n) };
    // The lead follows whoever at the brand wrote last, and the message we answer next (deals copy these from the lead)
    const a = addrOf(email.from);
    if (a && !/noocapcollab/i.test(a) && !OUR_DOMAINS.some((d) => a.endsWith('@' + d) || a.endsWith('.' + d))) props['Brand Email'] = { email: a };
    if (email.messageId) props['Message ID'] = { rich_text: rt(email.messageId) };
  }
  await notion('PATCH', `/pages/${leadPage.id}`, { properties: props }).catch(() => {});
}

// ---- Ready-made follow-ups (no AI, no cost). Two versions each, picked per lead so brands don't all get the same words ----
const NUDGE_TEXT = {
  2: [
    (b) => `Just bringing this back to the top of your inbox in case it got buried. Happy to answer any questions about the ${b} collaboration whenever you get a moment.`,
    (b) => `Wanted to check in once more on the ${b} collaboration. If you have any questions, just reply here and we'll get back to you.`, // no call offers: nobody is set up to take them
  ],
  3: [
    (b) => `I'll close the loop on this for now since the timing might not be right, but if the ${b} collaboration comes back on the table, just reply here and we can pick it up.`,
    (b) => `This will be my last note for now, as I don't want to crowd your inbox. Whenever ${b} is ready to move forward, reply to this thread and we'll take it from there.`,
  ],
};
const pickVersion = (id, n) => [...String(id || '')].reduce((h, c) => h + c.charCodeAt(0), 0) % n;
export function readyNudge({ nudge, brand, name, leadId, creator }) {
  const set = NUDGE_TEXT[nudge];
  if (!set) return null;
  const b = /unknown|^\W*$/i.test(String(brand || '')) ? 'this' : brand; // "Whenever <UNKNOWN> is ready" went out
  const nm = name && /^[A-Z][a-z'-]{1,20}$/.test(name) ? name : '';
  return `${nm ? `Hi ${nm},` : 'Hi,'}\n\n${set[pickVersion(leadId, set.length)](b)}\n\n${SIGN(creator)}`;
}

// ---- The negotiation playbook (NOOCAP rules) ----
// Quote the short-form rate first and share bundle/dedicated rates only when asked.
// Come down $100 per round, at most 3 rounds, never below the floor; the preferred zone is list down to "preferred min".
// Offers below the floor but above the lowball line go to Harsh for approval on Discord; lowballs get "this is our rate".
// Follow-ups: 3 days after our last email, then every 3 days, 3 in total. The first may offer the lock-in price ($200 off if they confirm that week).
export const RULES = { MIN_DEAL_USD: Number(process.env.LEADS_MIN_USD || 1000), STEP: 100, MAX_ROUNDS: 3, LOCK_IN_OFF: 200, FIRST_NUDGE_DAYS: 3, SECOND_NUDGE_DAYS: 3, MAX_NUDGES: 3, MAX_QUIET_DAYS: 12 }; // 3 follow-ups at 3, 5 and 9 days (see FOLLOW_GAPS), weekdays only; a lead quiet for longer than 12 days is cold
const r50 = (n) => Math.round(n / 50) * 50;

// New Notion columns this playbook needs, added once if missing (Harsh doesn't have to create them)
let schemaDone = false;
async function ensureSchema() {
  if (schemaDone) return;
  schemaDone = true;
  await notion('PATCH', `/data_sources/${DS.leads}`, { properties: { 'Ask USD': { number: {} }, 'Quoted For': { rich_text: {} }, 'Rate Holds': { number: {} }, 'Approval USD': { number: {} }, 'Thread Text': { rich_text: {} }, 'Thread At': { date: {} }, 'Contact Name': { rich_text: {} } } }).catch(() => {});
  await notion('PATCH', `/data_sources/${RATE_DS}`, { properties: { 'Preferred Min USD': { number: {} }, 'Floor USD': { number: {} }, 'Reject Below USD': { number: {} }, Includes: { rich_text: {} }, Default: { checkbox: {} } } }).catch(() => {});
}

export async function rateCard(creator) {
  await ensureSchema();
  const r = await notion('POST', `/data_sources/${RATE_DS}/query`, { page_size: 100, filter: { property: 'Creator', select: { equals: creator } } }).catch(() => ({ results: [] }));
  return (r.results || []).map((p) => {
    const g = (n) => plain(p.properties?.[n]);
    const list = Number(g('List USD') || 0), maxOff = Number(g('Max Discount USD') || 0);
    return { item: g('Deliverable'), list, pref: Number(g('Preferred Min USD') || 0), floor: Number(g('Floor USD') || 0) || (maxOff ? list - maxOff : 0), reject: Number(g('Reject Below USD') || 0), includes: g('Includes') || g('Notes') || '', isDefault: g('Default') === true };
  }).filter((i) => i.item && i.list > 0);
}

// The item we lead with: the row ticked Default, else anything short-form, else the cheapest
export const defaultItem = (card) => card.find((c) => c.isDefault) || card.find((c) => /short|reel/i.test(c.item)) || [...card].sort((a, b) => a.list - b.list)[0];

// Price bands for a set of deliverables. Blank rate-card cells fall back to the NOOCAP ratios ($1,800 → prefer ≥ $1,500, floor $1,200, lowball under $650)
function bands(rows) {
  const sum = (f) => rows.reduce((n, r) => n + f(r.c) * r.qty, 0);
  const list = sum((c) => c.list);
  const pref = Math.min(list, sum((c) => c.pref || r50(c.list * 5 / 6)));
  const floor = Math.min(pref, sum((c) => c.floor || r50(c.list * 2 / 3)));
  const reject = Math.min(floor - 50, sum((c) => c.reject || r50(c.list * 0.35)));
  return { list, pref, floor, reject };
}
const bandsFromList = (list, floor) => ({ list, pref: r50(list * 5 / 6), floor: floor || r50(list * 2 / 3), reject: r50(list * 0.35) });
// A lead quoted by hand before the PM (no "Quoted For"): keep their price, but the Rate Card's lines still hold
function legacyBands(card, ask) {
  const def = card.length ? defaultItem(card) : null;
  if (!def) return bandsFromList(ask);
  const b = bands([{ c: def, qty: 1 }]);
  return { list: ask, pref: Math.min(ask, b.pref), floor: Math.min(ask, b.floor), reject: b.reject, cardPref: b.pref };
}
const keyOf = (rows) => rows.map((r) => `${r.qty > 1 ? r.qty + ' × ' : ''}${r.c.item}`).join(' + ');
const rowsFromKey = (key, card) => String(key || '').split(' + ').map((part) => { const m = part.match(/^(\d+) × (.+)$/); const item = m ? m[2] : part; return { c: card.find((c) => c.item === item), qty: m ? Number(m[1]) : 1 }; });

// Pure decision: what to send (or ask Harsh), given the lead's state and what the brand just said.
// lead = { ask, quotedFor, quoted, floor, counters, holds } read from the Leads row
export function decide({ x, card, lead = {}, creator = 'Chris' }) {
  if (x.brand_offer_usd > 0 && x.brand_offer_usd < RULES.MIN_DEAL_USD && !x.brand_accepts_our_price) return { action: 'lost', offer: x.brand_offer_usd };
  if (x.other_questions) return { action: 'handoff', reason: x.other_questions };
  if (!card.length) return { action: 'handoff', reason: 'No rate card for this creator yet' };
  const req = (x.requested || []).map((r) => ({ c: card.find((c) => c.item === r.item), qty: Math.max(1, r.qty || 1) })).filter((r) => r.c);
  const reqKey = req.length ? keyOf(req) : '';
  const def = defaultItem(card);
  const askingNew = reqKey && reqKey !== lead.quotedFor && (lead.quotedFor || req.some((r) => r.c !== def || r.qty > 1));
  // Nothing quoted yet, or the brand is now asking about a different package (bundle, dedicated video): a fresh quote
  // The very first reply is always NOOCAP's standard email: one dedicated short-form video cross-posted everywhere, at the
  // flat first-reply rate ($1,500, FIRST_REPLY_USD in Vercel), even when they list a reel + story + TikTok. Only a long-form
  // ask (a dedicated YouTube video, integration, podcast) gets its own quote from the rate card.
  const longForm = req.some((r) => r.c !== def && /youtube (?:video|dedicated|integration)|dedicated youtube|long[- ]?form|integration|podcast|newsletter|live ?stream/i.test(r.c.item));
  // The flat first-reply price ($1,500) is Chris's. Other creators quote from their own rate card.
  if (!lead.ask && !longForm && def && FLAT_FIRST.includes(creator)) {
    const first = Number(process.env.FIRST_REPLY_USD || 1500);
    const b = bands([{ c: def, qty: 1 }]);
    const s = { list: first, pref: Math.min(b.pref, first), floor: Math.min(b.floor, first - RULES.STEP), reject: Math.min(b.reject, first - 2 * RULES.STEP), what: keyOf([{ c: def, qty: 1 }]), quotedFor: keyOf([{ c: def, qty: 1 }]), includes: def.includes || '', counters: 0, holds: 0 };
    return judge(x, { ...s, ask: first, first: true, standard: true }, true);
  }
  if (!lead.ask || askingNew) {
    const rows = req.length ? req : [{ c: def, qty: 1 }];
    const s = { ...bands(rows), what: keyOf(rows), quotedFor: keyOf(rows), includes: rows.map((r) => r.c.includes).filter(Boolean).join(' '), counters: 0, holds: 0 };
    return judge(x, { ...s, ask: s.list, first: !lead.ask, standard: rows.length === 1 && rows[0].c === def && rows[0].qty === 1 }, true);
  }
  let b = null;
  const rows = lead.quotedFor ? rowsFromKey(lead.quotedFor, card) : [];
  if (rows.length && rows.every((r) => r.c)) b = bands(rows);
  else b = legacyBands(card, lead.ask || lead.quoted);
  const incl = rows.filter((r) => r.c).map((r) => r.c.includes).filter(Boolean).join(' ');
  return judge(x, { ...b, ask: lead.ask, what: lead.quotedFor || 'the collaboration', quotedFor: lead.quotedFor, includes: incl, counters: lead.counters || 0, holds: lead.holds || 0 }, false);
}

function judge(x, s, first) {
  const { STEP, MAX_ROUNDS } = RULES;
  if (!first && x.brand_accepts_our_price) return { action: 'close', price: s.ask, ...s };
  const offer = x.brand_offer_usd > 0 ? x.brand_offer_usd : x.brand_refuses_paid ? 0 : null;
  if (offer === null) return first ? { action: 'quote', price: s.ask, ...s } : { action: 'none', ...s };
  // Hard floor: any paid offer under $1,000 isn't worth a reply. Lost, no email, no approval
  if (offer > 0 && offer < RULES.MIN_DEAL_USD) return { action: 'lost', offer, ...s };
  if (offer >= s.ask - STEP) return { action: 'close', price: offer, ...s };
  if (offer >= s.floor) {
    if (s.counters < MAX_ROUNDS) return { action: 'counter', price: Math.max(s.floor, s.ask - STEP), round: s.counters + 1, ...s };
    return { action: 'close', price: offer, ...s }; // three rounds done and they're still inside the target range: take it
  }
  if (offer >= s.reject && offer > 0) return { action: 'approval', offer, ...s };
  if (s.holds >= 1) return { action: 'decline', ...s }; // they came back low again after "this is our rate"
  return { action: 'hold', price: s.ask, offer, ...s };
}

const KIND = { quote: 'Quote', counter: 'Counter', close: 'Close deal', hold: 'Rate hold', decline: 'Decline' };
const leadState = (g) => ({ ask: Number(g('Ask USD') || 0) || (Number(g('Our Counters') || 0) > 0 ? Number(g('Floor USD') || 0) : Number(g('Quoted USD') || 0)), quotedFor: g('Quoted For') || '', quoted: Number(g('Quoted USD') || 0), floor: Number(g('Floor USD') || 0), counters: Number(g('Our Counters') || 0), holds: Number(g('Rate Holds') || 0) });
const pseudoOf = (g, email) => ({ brand: g('Brand'), creator: g('Creator') || 'Chris', stage: 'Negotiating', brandEmail: email ? addrOf(email.from) : g('Brand Email'), threadId: email?.threadId || g('Thread ID'), messageRfc: email?.messageId || g('Message ID'), threadSubject: email ? threadSubject(email.subject) : g('Thread Subject') });
const FALLBACK = {
  reply: () => `Thanks for your message. We're checking on this and will confirm the details with you shortly.`,
  quote: (d) => `Thanks for reaching out, we'd love to work with you! Our rate for ${d.what} is ${usd(d.price)}.${d.includes ? ' That includes ' + d.includes.replace(/\.$/, '') + '.' : ''} Let us know and we can get started.`,
  counter: (d) => `Thanks for coming back to us. We can do ${usd(d.price)} for ${d.what}.`,
  close: (d) => `${usd(d.price)} works for us. Please share the brief, and I'm adding our team at ${NOOCAP} to this thread, who will handle everything from here.`,
  hold: (d) => `Thanks for the offer. Our rate for ${d.what} is ${usd(d.price)}, so if that works for you we can go ahead, and if not we'll have to pass on this one.`,
  decline: () => `Thanks for coming back to us. Unfortunately that budget doesn't work for us, so we'll pass on this one, but we'd be glad to work together in the future.`,
  nudge: (d) => d.lockIn ? `Just following up on this. If you can lock it in this week, we can do ${usd(d.price)} for ${d.what}.` : `Just following up on this. Let us know if you'd like to go ahead, or if there's anything you need from us.`,
};

// NOOCAP's standard first reply for a short-form deal, word for word. Only the name, brand and price change.
// A greeting name only when it really looks like a person's first name: "Hi williamm", "Hi Dreamina" and "Hi Creator"
// went out (Nov 3 audit) from usernames and brand names
const firstName = (from, brand = '') => { const n = String(from || '').replace(/<.*>/, '').replace(/["']/g, '').trim().split(/\s+/)[0] || ''; const b = String(brand || '').toLowerCase().replace(/[^a-z]/g, ''); return /^[A-Z][a-z'-]{1,20}$/.test(n) && !/team|info|hello|partner|collab|marketing|brand|creator|support|admin|contact|sales|outreach|press|media|studio|official/i.test(n) && !(b && b.length >= 3 && (b.includes(n.toLowerCase()) || n.toLowerCase().includes(b))) ? n : 'there'; };
// Creators with their own standard first-reply email (anyone else gets an AI-written quote from their rate card)
const TEMPLATE_CREATORS = ['Chris', 'Lindsay'];
export function standardReply({ name, brand, price, extra = '', closing = '', creator = 'Chris' }) {
  if (creator === 'Lindsay') return `Hi ${name},

Thanks for reaching out! We'd love to collaborate${brand ? ' with ' + brand : ''}.
${extra ? '\n' + extra + '\n' : ''}
Our rate is ${usd(price)} for one short-form video/reel, cross-posted to YouTube Shorts, Instagram and TikTok.

Let us know if that works for you and we can move forward from there.
${closing ? '\n' + closing + '\n' : ''}
${SIGN('Lindsay')}`;
  return `Hi ${name},

Thanks for reaching out! We would love to work with you.
${extra ? '\n' + extra + '\n' : ''}
Our rate for a dedicated short-form video/reel is ${usd(price)}, which includes 1 video cross-posted across TikTok, Instagram Reels, YouTube Shorts, and Facebook Reels.

What's included:
• Concept & script written by us from your brief
• 2 rounds of revisions
• Multi-platform posting (TikTok, IG, YT Shorts, FB)
• Performance recap 7 days after posting

Let me know if that works for your budget and I'd be happy to move forward.
${closing ? '\n' + closing + '\n' : ''}
${SIGN(creator).replace(/^Best,/, 'Thanks,')}`;
}

// Facts for a reply that must answer the brand's questions: every rate on the creator's card and how our work runs.
// The writer answers each question from these (and the playbook) and only says "we'll confirm" for what isn't here.
function answerFacts(question, card, creator) {
  return {
    their_questions: question,
    our_rate_card: card.map((c) => `${c.item}: ${usd(c.list)}${c.includes ? ' (' + String(c.includes).slice(0, 160) + ')' : ''}`),
    how_we_work: 'We write the concept and script from their brief; they approve the script before filming; 2 rounds of revisions on the video; the first cut is shared as a Frame.io link; we post on the agreed date and send a performance recap 7 days after posting.',
    note: `Read their whole email and answer EVERY question they asked, in the order they asked, in short plain sentences. Quote a rate for each deliverable they asked about from our_rate_card (or the playbook), and keep price_usd exactly as given for the main quote. For a bundle, give the sum of the rates unless the rate card or playbook lists a bundle price. Timelines and process questions get a direct answer from how_we_work (if they propose a schedule or turnaround that fits, say it works). Say we'll confirm only for things not covered here: usage rights terms, exclusivity, contract or payment terms, or exact dates we can't know. Never invent numbers. ${creator} only does paid partnerships.`,
  };
}

// Write the email and file it as a Chris-inbox draft. The price in the email must be ours exactly, or a plain template is used.
async function draftLeadEmail({ kind, action, d, leadId, pseudo, cc = '', their = '', extra = {}, why, template, context, files }) {
  // Management replies to new brands themselves (pricing included); the PM only drafts follow-up nudges
  if (!leadKindAllowed(kind)) return { skipped: true, reason: 'management handles lead replies' };
  // A newer brand email on this lead replaces the reply still waiting for the older one, so there's one draft per lead
  if (leadId) await retireAnswered({ leadId, at: new Date().toISOString() }).catch(() => []);
  if (template) return alertWa(await createDraft({ kind, deal: pseudo, subject: 'Re: ' + (pseudo.threadSubject || pseudo.brand), body: template, cc, sendFrom: pseudo.creator || 'Chris', leadId, notify: false, why, context, files }));
  const facts = { deliverables: d.what, includes: d.includes || undefined, their_latest_message: their ? their.slice(0, 1500) : undefined, today: todayIST(), ...extra };
  if (d.price != null) facts.price_usd = usd(d.price);
  const mail = await writeEmail({ kind, deal: pseudo, signature: SIGN(pseudo.creator || 'Chris'), facts });
  const digits = d.price != null ? String(Math.round(d.price)) : null;
  if (!mail.body || (digits && !mail.body.replace(/[,\s]/g, '').includes(digits))) mail.body = `Hi,\n\n${FALLBACK[action](d)}\n\n${SIGN(pseudo.creator || 'Chris')}`;
  return alertWa(await createDraft({ kind, deal: pseudo, subject: mail.subject, body: mail.body, cc, sendFrom: pseudo.creator || 'Chris', leadId, notify: false, why, context, files }));
}

// Chris-inbox drafts skip the generic Discord ping (the lead flow sends its own), but still land on WhatsApp as a card
async function alertWa(r) {
  if (r?.created) { try { const W = await import('./whatsapp.js'); await W.alertDraft(r.id); } catch (e) { console.error('WhatsApp draft alert failed', e.message); } }
  return r;
}

// The catch-up only makes sense when the PM may draft lead replies or quotes
export const catchUpWanted = () => ['Reply', 'Quote', 'Counter', 'Rate hold', 'Close deal'].some(leadKindAllowed);

async function negotiate({ email, x, leadPage, creator }) {
  const g = (n) => plain(leadPage.properties?.[n]);
  // No quotes, rate holds or counters: management prices and answers new brands. The lead is still recorded so the
  // follow-ups can nudge the brand once management has replied.
  if (!['Quote', 'Counter', 'Rate hold', 'Close deal'].some(leadKindAllowed)) {
    if (!/^Waiting on brand|^Replied/i.test(g('Next Step') || '')) await notion('PATCH', `/pages/${leadPage.id}`, { properties: { 'Next Step': { rich_text: rt('New brand: management to reply with pricing') } } }).catch(() => {});
    return 'management replies to this brand (no quote drafted)';
  }
  const card = await rateCard(creator);
  if (!card.length) return 'no rate card yet, nothing drafted';
  const d = decide({ x, card, lead: leadState(g), creator });
  const brand = g('Brand') || x.brand || 'Brand';
  const numbers = {};
  if (d.list && d.quotedFor && d.quotedFor !== g('Quoted For')) Object.assign(numbers, { 'Quoted USD': { number: d.list }, 'Floor USD': { number: d.floor } });
  const link = process.env.PM_PUBLIC_URL ? `\n→ Approve or decline: ${process.env.PM_PUBLIC_URL.replace(/\/$/, '')}/#deals` : `\n→ [Lead in Notion](${leadPage.url})`;
  // The brand asked something besides price (usage rights, dates, contract terms): the PM still drafts the reply,
  // with the price step it would take anyway, and the question is flagged on the draft for Harsh to answer or edit.
  // Only a missing rate card stops it from drafting.
  const question = x.other_questions ? String(x.other_questions) : '';
  let base = d;
  if (question && card.length) base = decide({ x: { ...x, other_questions: null }, card, lead: leadState(g), creator });
  if (base.action === 'handoff') {
    await notion('PATCH', `/pages/${leadPage.id}`, { properties: { ...numbers, 'Next Step': { rich_text: rt('Needs you: ' + base.reason) } } });
    await discord(`💬 **${brand} × ${creator} · needs you** (${creator}'s inbox)\n• ${String(base.reason).slice(0, 220)}\n→ [Lead in Notion](${leadPage.url})`, 'pm');
    return 'handed to Harsh: ' + base.reason;
  }
  const ctx = `From: ${email.from || ''}\nDate: ${email.date || ''}\n\n${latestText(email.text).slice(0, 2500)}`;
  const flag = question ? `Needs you: ${question.slice(0, 200)} · ` : '';
  const pingQ = async (what) => discord(`💬 **${brand} × ${creator} · reply drafted, needs your eye** (${creator}'s inbox)\n• They asked: ${question.slice(0, 220)}\n• ${what}${process.env.PM_PUBLIC_URL ? `\n→ [Review in Approvals](${process.env.PM_PUBLIC_URL.replace(/\/$/, '')}/#approvals)` : ''}`, 'pm').catch(() => {});
  if (question && base.action === 'none') {
    // Nothing to say on price: a plain reply to their question, kept neutral (we confirm details, never invent terms)
    await draftLeadEmail({ files: email.attachments, context: ctx, kind: 'Reply', action: 'reply', d: { price: null, what: g('Quoted For') || g('Deliverables') || 'the collaboration' }, leadId: leadPage.id, pseudo: pseudoOf(g, email), cc: ccOf(email), their: latestText(email.text), extra: { ...answerFacts(question, card, creator), what_they_asked_us_for: question, also: 'If they asked us to send something we do not have here (analytics, media kit, documents), say we will send it over, without dates. Never repeat back things the brand said are undecided on their side and never ask them to share details they have not offered.' }, why: `${flag}${brand}: reply to their question` });
    await notion('PATCH', `/pages/${leadPage.id}`, { properties: { ...numbers, 'Next Step': { rich_text: rt(`Needs you: ${question.slice(0, 300)} (reply waiting in Approvals)`) } } });
    await pingQ('Reply waiting in Approvals, check its answers before sending');
    return 'reply to their question drafted';
  }
  Object.assign(d, base);
  // They still have questions or want stats before deciding: never close the deal on top of that, answer them instead
  if (question && d.action === 'close') {
    await draftLeadEmail({ files: email.attachments, context: ctx, kind: 'Reply', action: 'reply', d: { price: null, what: d.what }, leadId: leadPage.id, pseudo: pseudoOf(g, email), cc: ccOf(email), their: latestText(email.text), extra: { ...answerFacts(question, card, creator), what_they_asked_us_for: question, our_rate_usd: usd(d.price), also: 'They have not agreed yet: they want answers or stats first. Do not say the price is agreed and do not ask for a brief. Answer what you can, say we will send what they asked for, and keep our rate as it is.' }, why: `${flag}${brand}: they want answers before deciding (our rate ${usd(d.price)})` });
    await notion('PATCH', `/pages/${leadPage.id}`, { properties: { ...numbers, 'Next Step': { rich_text: rt(`Needs you: ${question.slice(0, 300)} (reply waiting in Approvals)`) } } });
    await pingQ('Reply waiting in Approvals, add what they asked for before sending');
    return 'reply to their questions drafted (not closing yet)';
  }
  if (question && ['approval', 'lost'].includes(d.action)) await pingQ(d.action === 'lost' ? 'Their offer is under our minimum, so no reply was drafted' : 'Their offer is below our floor, approve or decline it on Brand deals');
  if (d.action === 'approval') {
    await notion('PATCH', `/pages/${leadPage.id}`, { properties: { ...numbers, Status: { select: { name: 'Needs approval' } }, 'Approval USD': { number: d.offer }, 'Next Step': { rich_text: rt(`Approve or decline ${usd(d.offer)} (our ask ${usd(d.ask)}, floor ${usd(d.floor)})`) } } });
    await discord(`🟡 **${brand} × ${creator} · approval needed**\n• The brand is insisting on ${usd(d.offer)} for ${d.what} and wants to proceed at that budget\n• Our ask ${usd(d.ask)}, lowest we go on our own ${usd(d.floor)}${link}`, 'pm');
    return `asked Harsh to approve ${usd(d.offer)}`;
  }
  if (d.action === 'lost') {
    await notion('PATCH', `/pages/${leadPage.id}`, { properties: { ...numbers, Status: { select: { name: 'Lost' } }, 'Next Step': { rich_text: rt(`Lost: offer ${usd(d.offer)} is under our ${usd(RULES.MIN_DEAL_USD)} minimum, not answered`) } } });
    return `marked Lost, offer ${usd(d.offer)} under the ${usd(RULES.MIN_DEAL_USD)} minimum`;
  }
  if (d.action === 'none') { if (Object.keys(numbers).length) await notion('PATCH', `/pages/${leadPage.id}`, { properties: numbers }); return 'nothing to answer'; }
  const kind = KIND[d.action];
  const cc = [ccOf(email), ...(d.action === 'close' ? [NOOCAP] : [])].filter(Boolean).join(', ');
  const tag = `${d.price != null ? `[price:${Math.round(d.price)}]` : ''}${d.action === 'quote' ? `[for:${d.quotedFor}]` : ''}`;
  const label = { quote: `quote at ${usd(d.price)}`, counter: `counter ${d.round} of ${RULES.MAX_ROUNDS} at ${usd(d.price)}`, close: `close at ${usd(d.price)}`, hold: `"this is our rate" at ${usd(d.price)} (they offered ${usd(d.offer || 0)})`, decline: 'decline (still too low after our rate)' }[d.action];
  // First reply on a short-form deal: the standard NOOCAP email (quote, or the same email at our counter / with the "otherwise we pass" line)
  let template = null;
  // The fixed first-reply email is only for a plain "what's your rate?". When they asked anything else (other formats,
  // a bundle, dates, process) the reply is written from their actual email so every question gets answered.
  if (!question && d.first && d.standard && TEMPLATE_CREATORS.includes(creator) && ['quote', 'counter', 'hold'].includes(d.action)) {
    const t = { name: firstName(email.from, brand), brand, price: d.price, creator };
    if (d.action === 'counter') t.extra = 'Thanks for sharing your budget. We have put together the best rate we can do for you below.';
    if (d.action === 'hold') t.closing = `If that rate works for you we can go ahead, otherwise we'll have to pass on this one.`;
    if (question) t.closing = [t.closing, `On your other points, we'll confirm the details with you shortly.`].filter(Boolean).join(' ');
    template = standardReply(t);
  }
  const extra = { ...(d.action === 'quote' ? { first_reply: true } : d.action === 'hold' ? { their_offer_usd: usd(d.offer || 0) } : {}), ...(question ? answerFacts(question, card, creator) : {}) };
  await draftLeadEmail({ files: email.attachments, context: ctx, template, kind, action: d.action, d, leadId: leadPage.id, pseudo: pseudoOf(g, email), cc, their: latestText(email.text), extra, why: `${flag}${brand}: ${label} for ${d.what} (list ${usd(d.list)}, floor ${usd(d.floor)}) ${tag}` });
  await notion('PATCH', `/pages/${leadPage.id}`, { properties: { ...numbers, 'Next Step': { rich_text: rt(`${question ? 'Needs you: ' + question.slice(0, 200) + ' · ' : ''}${kind} ${d.price != null ? 'at ' + usd(d.price) + ' ' : ''}waiting in Approvals`) } } });
  if (question) await pingQ(`${kind} drafted${d.price != null ? ' at ' + usd(d.price) : ''}, check its answers before sending`);
  return `${kind.toLowerCase()} drafted${d.price != null ? ' at ' + usd(d.price) : ''}`;
}

// Harsh approved a below-floor offer on the dashboard: draft the close at that rate
export async function approveLead(leadId, price) {
  const lp = await notion('GET', `/pages/${leadId}`);
  const g = (n) => plain(lp.properties?.[n]);
  const amount = Number(price || g('Approval USD') || 0);
  if (!amount) throw new Error('No amount to approve');
  const d = { price: amount, what: g('Quoted For') || g('Deliverables') || 'the collaboration' };
  await draftLeadEmail({ kind: 'Close deal', action: 'close', d, leadId, pseudo: pseudoOf(g), cc: NOOCAP, extra: { approved_by_team: true }, why: `${g('Brand')}: close at ${usd(amount)}, approved by Harsh [price:${Math.round(amount)}]` });
  await notion('PATCH', `/pages/${leadId}`, { properties: { Status: { select: { name: 'Negotiating' } }, 'Next Step': { rich_text: rt(`Approved at ${usd(amount)}: close email waiting in Approvals`) } } });
  clearCache();
  return { ok: true, drafted: 'Close deal', price: amount };
}

// Harsh said no: draft a polite decline; the lead moves to Lost when it's sent
export async function declineLead(leadId) {
  const lp = await notion('GET', `/pages/${leadId}`);
  const g = (n) => plain(lp.properties?.[n]);
  await draftLeadEmail({ kind: 'Decline', action: 'decline', d: { price: null, what: g('Quoted For') || g('Deliverables') || 'the collaboration' }, leadId, pseudo: pseudoOf(g), why: `${g('Brand')}: decline, Harsh said no to ${usd(Number(g('Approval USD') || 0))}` });
  await notion('PATCH', `/pages/${leadId}`, { properties: { Status: { select: { name: 'Negotiating' } }, 'Next Step': { rich_text: rt('Declined by Harsh: decline email waiting in Approvals') } } });
  clearCache();
  return { ok: true, drafted: 'Decline' };
}

// After a negotiation email from Chris's inbox is sent: move the lead along
export async function afterLeadSend(draft) {
  const lp = await notion('GET', `/pages/${draft.leadId}`);
  const g = (n) => plain(lp.properties?.[n]);
  let price = Number((draft.why.match(/\[price:(\d+)\]/) || [])[1] || 0);
  const quotedFor = (draft.why.match(/\[for:([^\]]+)\]/) || [])[1];
  // What actually went out wins over what the PM drafted: someone may have changed the price or rewritten the email
  // in Approvals (a $1,700 counter edited into "$1,500 works, send the contract"), so the lead must remember that
  const sent = String(draft.body || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ');
  const amounts = [...sent.matchAll(/\$\s?(\d[\d,]*)(?:\.\d+)?\s?(k\b)?/gi)].map((m) => Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1)).filter((n) => n >= 100);
  if (amounts.length && !amounts.includes(price)) price = amounts[0];
  const handedOver = draft.kind !== 'Lead follow-up' && isHandover(sent, '', draft.cc);
  if (handedOver && draft.kind !== 'Decline') draft = { ...draft, kind: 'Close deal' };
  const props = { 'Last Our Email': { date: { start: new Date().toISOString() } } };
  const waiting = { select: { name: 'Waiting on brand' } };
  if (/^Needs you/i.test(g('Next Step') || '')) props['Next Step'] = { rich_text: rt(`Replied ${todayIST()} (${draft.kind.toLowerCase()}), waiting on the brand`) };
  if (price && ['Quote', 'Counter', 'Rate hold', 'Lead follow-up'].includes(draft.kind)) props['Ask USD'] = { number: price };
  if (draft.kind === 'Quote') Object.assign(props, { Status: waiting, 'Our Counters': { number: 0 }, 'Rate Holds': { number: 0 }, 'Follow-ups': { number: 0 }, ...(quotedFor ? { 'Quoted For': { rich_text: rt(quotedFor) } } : {}) });
  if (draft.kind === 'Counter') Object.assign(props, { Status: waiting, 'Our Counters': { number: Number(g('Our Counters') || 0) + 1 }, 'Follow-ups': { number: 0 } });
  if (draft.kind === 'Rate hold') Object.assign(props, { Status: waiting, 'Rate Holds': { number: Number(g('Rate Holds') || 0) + 1 } });
  if (draft.kind === 'Lead follow-up') props['Follow-ups'] = { number: Number(g('Follow-ups') || 0) + 1 };
  if (draft.kind === 'Reply' && ['New offer', 'Negotiating'].includes(g('Status'))) props.Status = { select: { name: 'Waiting on brand' } };
  if (draft.kind === 'Decline') Object.assign(props, { Status: { select: { name: 'Lost' } }, 'Next Step': { rich_text: rt('Declined') } });
  if (draft.kind === 'Close deal') Object.assign(props, { Status: { select: { name: 'Locked' } }, ...(price ? { 'Agreed USD': { number: price } } : {}), 'Next Step': { rich_text: rt('Handed to noocapcollab: waiting for the brief') } });
  await notion('PATCH', `/pages/${draft.leadId}`, { properties: props });
}

// Heartbeat: brand quiet after our quote (or after saying they'll get back to us).
// Nudge 1 after 3 days offers the lock-in price ($200 off if they confirm this week, never below preferred min);
// nudges 2 and 3 come 3 days apart. Then we stop.
// The amount the brand offered in its own latest message (quoted history ignored), or null.
// "Your $1,500 rate is above our budget, could you do $700?" -> 700 (the smallest amount in an offer-style message).
export function brandOfferIn(threadText) {
  const t = String(threadText || '');
  const m = t.match(/^From:\s*(.*)\nDate:.*\n\n([\s\S]*)$/);
  if (!m || /chriscordero|noocap/i.test(m[1]) || OUR_DOMAINS.some((d) => m[1].toLowerCase().includes('@' + d))) return null; // latest message is ours
  const top = m[2].split(/\n\s*(?:On .{4,200}wrote:|发件人|-{2,}\s*Original|From:\s)/i)[0];
  if (!/\b(budget|offer|meet us|could you do|can you do|would you (?:do|accept|consider)|afford|pay|possibility)\b/i.test(top)) return null;
  const nums = [...top.matchAll(/(?:\$|USD\s?)\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b)?|(\d[\d,]*(?:\.\d+)?)\s?(k\b)?\s?(?:USD|dollars)\b/gi)]
    .map((x) => parseFloat(String(x[1] || x[3]).replace(/,/g, '')) * ((x[2] || x[4]) ? 1000 : 1)).filter((n) => n >= 50);
  return nums.length ? Math.min(...nums) : null;
}

// Catch-up for brand emails the PM read but only pinged about (before it drafted replies to questions):
// a lead still marked "Needs you" where the brand wrote last, in the last 3 days, with no draft waiting.
// Rebuilds the email from the stored thread, reads it again and drafts the reply. A few per run.
export async function catchUpUnanswered({ max = 6, days = 14 } = {}) {
  // Management writes every lead reply (only follow-ups are drafted): nothing here could be drafted, so don't read
  // the same leads with the AI every 15 minutes for nothing.
  if (!catchUpWanted()) return [];
  // Every "Your call" lead (the brand asked something, Next Step "Needs you") gets its reply drafted into Approvals,
  // so nobody has to open Notion. Done once per brand email: any draft for this lead (waiting, sent or rejected)
  // made after their latest email counts, so a rejected draft is never written again.
  const r = await notion('POST', `/data_sources/${DS.leads}/query`, { page_size: 60, filter: { or: ['New offer', 'Negotiating'].map((n) => ({ property: 'Status', select: { equals: n } })) }, sorts: [{ property: 'Last Brand Email', direction: 'descending' }] }).catch(() => ({ results: [] }));
  const done = [];
  for (const p of r.results || []) {
    if (done.length >= max) break;
    const g = (n) => plain(p.properties?.[n]);
    const theirs = g('Last Brand Email'), ours = g('Last Our Email'), next = g('Next Step') || '';
    if (!theirs || (Date.now() - Date.parse(theirs)) / 864e5 > days) continue;
    if (ours && Date.parse(ours) >= Date.parse(theirs)) continue;
    if (!/^Needs you/i.test(next) && g('Status') !== 'New offer') continue;
    const thread = threadOf(p);
    if (!thread || !g('Brand Email')) continue;
    const answered = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 1, filter: { and: [{ property: 'Lead', relation: { contains: p.id } }, { timestamp: 'created_time', created_time: { on_or_after: theirs } }] } }).then((q) => (q.results || []).length > 0).catch(() => true);
    if (answered) continue;
    const head = thread.match(/^From:\s*(.*)\nDate:\s*(.*)\n\n([\s\S]*)$/);
    const email = { from: head ? head[1] : g('Brand Email'), date: head ? head[2] : theirs, text: head ? head[3] : thread, subject: 'Re: ' + (g('Thread Subject') || g('Brand')), threadId: g('Thread ID'), messageId: g('Message ID'), to: '', cc: '', attachments: [] };
    const creator = g('Creator') || 'Chris';
    const card = await rateCard(creator);
    try {
      const { x } = await readLead(email, creator, false, card.map((c) => c.item), true);
      let did = x.is_lead ? await negotiate({ email, x, leadPage: p, creator }) : 'not a lead';
      const made = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 1, filter: { and: [{ property: 'Status', select: { equals: 'Draft' } }, { property: 'Lead', relation: { contains: p.id } }] } }).then((q) => (q.results || []).length > 0).catch(() => false);
      if (!made && x.is_lead && !/Lost|approve/i.test(did)) {
        // Nothing came out of the negotiation rules: still put a reply to their message in Approvals
        const question = x.other_questions || next.replace(/^Needs you:\s*/i, '');
        await draftLeadEmail({ kind: 'Reply', action: 'reply', d: { price: null, what: g('Quoted For') || g('Deliverables') || 'the collaboration' }, leadId: p.id, pseudo: pseudoOf(g, email), their: latestText(email.text), context: `From: ${email.from}\nDate: ${email.date}\n\n${latestText(email.text).slice(0, 2500)}`, extra: { what_they_asked_us_for: question, our_rate_usd: g('Ask USD') || g('Quoted USD') ? usd(Number(g('Ask USD') || g('Quoted USD'))) : undefined, note: 'Reply to what they actually asked us. If they asked us to send something we do not have here, say we will send it over. If they asked about terms, say we will confirm shortly. Never agree to terms, never invent details, and never say we are keen on unpaid work.' }, why: `Needs you: ${String(question).slice(0, 200)} · ${g('Brand')}: reply to their message` });
        did = 'reply drafted';
      }
      done.push(`${g('Brand')}: ${did}`);
    } catch (e) { done.push(`${g('Brand')}: error ${String(e.message).slice(0, 80)}`); }
  }
  return done;
}

// For the n8n label sync: every lead touched in the last `days` days, with the Gmail label its status calls for.
// Gmail then always matches Notion, even when a lead changes without a new email (follow-ups ending, approvals, edits by hand).
export async function labelPlan({ days = 30 } = {}) {
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const out = [];
  let cursor;
  do {
    const r = await notion('POST', `/data_sources/${DS.leads}/query`, { page_size: 100, start_cursor: cursor, filter: { timestamp: 'last_edited_time', last_edited_time: { on_or_after: since } } });
    for (const p of r.results || []) {
      const g = (n) => plain(p.properties?.[n]);
      const label = GMAIL_LABEL[g('Status')];
      if (label && g('Thread ID')) out.push({ threadId: g('Thread ID'), label, brand: g('Brand'), status: g('Status'), creator: g('Creator') || 'Chris' });
    }
    cursor = r.has_more ? r.next_cursor : null;
  } while (cursor && out.length < 500);
  return { labels: [...new Set(Object.values(GMAIL_LABEL))], threads: out };
}

// Chris (or the team) said yes and looped noocapcollab in, asking for the contract or brief: the deal is ours to run.
// "That works for me ... Please send over the contract and brand brief and I am looping noocapcollab" (TapNow x Chris,
// Nov 6) was missed because only "works for us" counted.
export function isHandover(text, to = '', cc = '') {
  const mine = String(text || '');
  if (!/noocapcollab/i.test(`${mine} ${to || ''} ${cc || ''}`) || !/\b(contract|brief)\b/i.test(mine)) return false;
  const yes = /(move forward|go ahead|proceed|works (?:perfectly |great |well |fine )?for (?:us|me)|that works|sounds (?:good|great)|happy to|book (?:this|the)|agreed|confirm(?:ed)? the rate|let'?s do (?:it|this))/i.test(mine);
  const asks = /\b(send|share)\b[^.\n]{0,40}\b(contract|brief)\b/i.test(mine) || /\blooping\b|\blooped\b|\bcc'?(?:ing|ed)\b|\badding\b[^.\n]{0,30}noocapcollab/i.test(mine);
  return yes && asks;
}

// After the handover the brand owes the contract and brief. If they go quiet, chase them on the same thread from the
// creator's inbox, noocapcollab copied: at most 2 follow-ups, 3 days apart, then it goes to Harsh (Harsh, Nov 12).
// Ready-made text, no AI.
export const BRIEF_CHASE = { MAX: 2, GAP_DAYS: 3, FIRST_WITHIN_DAYS: 10 };
const BRIEF_TEXT = [
  (b) => `Just following up on the contract and brief for ${b}. Once we have them, we can move straight into scripting and stay on the timeline we agreed.`,
  (b) => `Checking in once more on the contract and brief for ${b}. Could you send them over when you get a chance so we can get started?`,
];
export function briefChaseText({ n, brand, name, creator }) {
  const b = /unknown|^\W*$/i.test(String(brand || '')) ? 'this collaboration' : brand;
  const nm = name && /^[A-Z][a-z'-]{1,20}$/.test(name) ? name : '';
  return `${nm ? `Hi ${nm},` : 'Hi,'}\n\n${BRIEF_TEXT[Math.min(n, BRIEF_TEXT.length) - 1](b)}\n\n${SIGN(creator)}`;
}
// Should this handed-over lead get a brief chase now? n = brief chases already sent
export function briefChaseDue({ status, nextStep, lastOur, lastBrand, n, now = Date.now(), dealHasBrief = false }) {
  if (status !== 'Locked' || !/^Handed to noocapcollab/i.test(nextStep || '') || dealHasBrief) return null;
  if (!lastOur || (lastBrand && Date.parse(lastBrand) > Date.parse(lastOur))) return null; // the brand answered: no chase
  const days = (now - Date.parse(lastOur)) / 864e5;
  if (days < BRIEF_CHASE.GAP_DAYS) return null;
  // a handover older than this was never chased: too stale to start now (it goes to Harsh by hand)
  if (n === 0 && days > BRIEF_CHASE.FIRST_WITHIN_DAYS) return null;
  if (n > 0 && days > 14) return null;
  if (n >= BRIEF_CHASE.MAX) return 'handoff';
  return 'chase';
}

// The deal this handed-over lead became, if there is one: the deal's own follow-ups take over and the lead is never
// chased for a contract or brief again. Pure. Same email thread, or same brand and creator with the deal opened around
// or after the lead itself. It used to count back 30 days from our LAST email, which moves on every time we write, so a
// running deal fell out of it (Holo AI x Chris, Dec 28: deal opened Nov 17, contract in and script sent Nov 19, our last
// email Dec 23, and Bruna was asked for the contract and brief). A finished deal from before the lead is another campaign.
const brandKey = (s) => String(s || '').toLowerCase().replace(/\.(ai|io|app|com|co)\b|\b(ai|app)\b/g, '').replace(/[^a-z0-9]/g, '');
export function dealOfLead({ creator, brand, threadId, created, lastOur }, deals = []) {
  const k = brandKey(brand);
  const starts = [created, lastOur].map((x) => Date.parse(x || '')).filter(Number.isFinite);
  const from = starts.length ? Math.min(...starts) - 30 * 864e5 : 0;
  const same = deals.filter((d) => d.creator === creator);
  return same.find((d) => d.threadId && d.threadId === threadId)
    || same.find((d) => k && brandKey(d.brand) === k && Date.parse(d.created || 0) >= from) || null;
}

export async function briefChases() {
  if (isWeekend()) return [];
  const r = await notion('POST', `/data_sources/${DS.leads}/query`, { page_size: 100, filter: { and: [{ property: 'Status', select: { equals: 'Locked' } }, { property: 'Next Step', rich_text: { starts_with: 'Handed to noocapcollab' } }] } }).catch(() => ({ results: [] }));
  const out = [];
  const deals = await openDeals({ withClosed: true }).catch(() => []);
  for (const p of r.results || []) {
    const g = (n) => plain(p.properties?.[n]);
    const creator = g('Creator') || 'Chris';
    // Once the brand has written to noocapcollab there is a deal, and the deal's own follow-ups take over from here
    const deal = dealOfLead({ creator, brand: g('Brand'), threadId: g('Thread ID'), created: p.created_time, lastOur: g('Last Our Email') }, deals);
    const dealHasBrief = !!deal;
    const sent = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 10, filter: { and: [{ property: 'Lead', relation: { contains: p.id } }, { property: 'Why', rich_text: { starts_with: 'Brief chase' } }] } }).then((q) => q.results || []).catch(() => null);
    if (!sent) continue;
    // one already drafted (made before these sent on their own): send it now
    const waitingDraft = sent.find((x) => plain(x.properties?.Status) === 'Draft');
    if (waitingDraft) {
      try { const { autoSend } = await import('./outbox.js'); const s = await autoSend(waitingDraft.id); if (s?.held) throw new Error('held for Harsh'); out.push(`${g('Brand')}: waiting brief chase sent`); }
      catch (e) { out.push(`${g('Brand')}: waiting brief chase not sent: ${String(e.message).slice(0, 120)}`); }
      continue;
    }
    if (sent.some((x) => ['Approved', 'Sending'].includes(plain(x.properties?.Status)))) continue; // one is already on its way
    const n = sent.filter((x) => plain(x.properties?.Status) === 'Sent').length;
    const due = briefChaseDue({ status: g('Status'), nextStep: g('Next Step'), lastOur: g('Last Our Email'), lastBrand: g('Last Brand Email'), n, dealHasBrief });
    if (!due) continue;
    if (due === 'handoff') {
      await notion('PATCH', `/pages/${p.id}`, { properties: { 'Next Step': { rich_text: rt(`No contract or brief after ${n} follow-ups: Harsh to decide`) } } }).catch(() => {});
      try { const { discord } = await import('./briefs.js'); await discord(`🙋 **Over to you: ${g('Brand')} × ${creator}**\nNo contract or brief after ${n} follow-ups. I've stopped chasing.`, 'pm'); } catch { /* alert only */ }
      out.push(`${g('Brand')}: handed to Harsh`);
      continue;
    }
    const name = g('Contact Name') || nameFromEmail(g('Brand Email')) || '';
    const body = briefChaseText({ n: n + 1, brand: g('Brand'), name, creator });
    // Sent straight away, no approval card (Harsh, Nov 12: "don't ask for approval for the brief and contract chasing")
    const pseudo = pseudoOf(g);
    const res = await createDraft({ kind: 'Lead follow-up', deal: pseudo, subject: 'Re: ' + (pseudo.threadSubject || pseudo.brand), body, cc: 'noocapcollab@gmail.com', sendFrom: creator, leadId: p.id, notify: false,
      why: `Brief chase ${n + 1} of ${BRIEF_CHASE.MAX}: ${g('Brand')} has not sent the contract or brief since ${String(g('Last Our Email')).slice(0, 10)}` });
    let sentNow = '';
    if (res?.created && res.id) {
      try { const { autoSend } = await import('./outbox.js'); const s = await autoSend(res.id); sentNow = s?.held ? ' held for Harsh' : ' sent'; }
      catch (e) { sentNow = ` not sent: ${String(e.message).slice(0, 120)}`; }
    }
    out.push(`${g('Brand')}: brief chase ${n + 1}${res?.created ? sentNow : ' (not drafted)'}`);
  }
  return out;
}

export async function leadFollowUps() {
  if (isWeekend()) return []; // no follow-ups on Saturday or Sunday
  const { LOCK_IN_OFF, FIRST_NUDGE_DAYS, SECOND_NUDGE_DAYS, MAX_NUDGES, MAX_QUIET_DAYS } = RULES;
  const r = await notion('POST', `/data_sources/${DS.leads}/query`, { page_size: 100, filter: { property: 'Status', select: { equals: 'Waiting on brand' } }, sorts: [{ property: 'Last Our Email', direction: 'ascending' }] }).catch(() => ({ results: [] }));
  const made = [];
  const PER_RUN = 8; // each follow-up is written by the AI; the rest are picked up on the next run a few minutes later
  const threadsDone = new Set(); // two lead rows on one email thread must not each send a nudge
  for (const p of r.results || []) {
    if (made.length >= PER_RUN) break;
    const g = (n) => plain(p.properties?.[n]);
    const th = g('Thread ID');
    if (th && threadsDone.has(th)) continue;
    if (th) {
      threadsDone.add(th);
      const busy = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 1, filter: { and: [{ property: 'Status', select: { equals: 'Draft' } }, { property: 'Gmail Thread ID', rich_text: { equals: th } }] } }).then((q) => (q.results || []).length > 0).catch(() => false);
      if (busy) continue;
    }
    const our = g('Last Our Email'), theirs = g('Last Brand Email');
    if (theirs && (!our || Date.parse(theirs) > Date.parse(our)) && /^Needs you/i.test(g('Next Step') || '')) continue; // the brand asked something and is waiting on our answer, not on a nudge
    const last = [our, theirs].filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
    if (!last || !g('Brand Email')) continue;
    const st = leadState(g);
    if (!st.ask) continue;
    const nudges = Number(g('Follow-ups') || 0);
    const days = (Date.now() - Date.parse(last)) / 864e5;
    if (nudges >= MAX_NUDGES || days > MAX_QUIET_DAYS || days < followGap(nudges)) continue;
    const pending = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 1, filter: { and: [{ property: 'Status', select: { equals: 'Draft' } }, { property: 'Lead', relation: { contains: p.id } }] } }).catch(() => ({ results: [] }));
    if ((pending.results || []).length) continue;
    { const { recentlyDropped } = await import('./outbox.js'); if (await recentlyDropped({ leadId: p.id })) continue; } // rejected or expired lately: don't rewrite it every run
    const card = await rateCard(g('Creator') || 'Chris');
    // Lowball or no-fee leads are Lost, not chased: gifted/affiliate-only, or the brand's last offer is under the creator's lowball line
    const def = card.length ? defaultItem(card) : null;
    const lowLine = Math.max(def ? bands([{ c: def, qty: 1 }]).reject : 0, RULES.MIN_DEAL_USD);
    const theirOffer = brandOfferIn(threadOf(p));
    const noFee = ['Gifted', 'Affiliate'].includes(g('Type'));
    if (noFee || (lowLine && theirOffer && theirOffer < lowLine)) {
      const why = noFee ? 'no fee offered (gifted or affiliate only)' : `brand's last offer ${usd(theirOffer)} is under the ${usd(lowLine)} lowball line`;
      await notion('PATCH', `/pages/${p.id}`, { properties: { Status: { select: { name: 'Lost' } }, 'Next Step': { rich_text: rt(`Lost: ${why}`) } } }).catch(() => {});
      continue;
    }
    const rows = st.quotedFor ? rowsFromKey(st.quotedFor, card) : [];
    const b = rows.length && rows.every((x) => x.c) ? bands(rows) : legacyBands(card, st.ask);
    // The lock-in discount never goes under the Rate Card's preferred minimum ($1,500 for a $1,800 short-form)
    const prefLine = Math.max(b.pref, b.cardPref || 0);
    // Leads quoted by hand before the PM: the stored price was guessed from old emails, so their follow-ups never name a price
    const legacy = !st.quotedFor;
    const lockIn = !legacy && nudges === 0 && st.counters === 0 && st.ask - LOCK_IN_OFF >= prefLine;
    const price = lockIn ? st.ask - LOCK_IN_OFF : st.ask;
    // The stored email thread if we have it; otherwise the summary the PM wrote when it read the thread
    const summary = [g('Offer') && `What this deal is about: ${g('Offer')}`, g('Deliverables') && `Deliverables: ${g('Deliverables')}`, g('Platforms') && `Platforms: ${g('Platforms')}`, g('Next Step') && `Where it stood: ${g('Next Step')}`, g('Thread Subject') && `Email subject: ${g('Thread Subject')}`].filter(Boolean).join('\n');
    const conversation = threadOf(p) || (g('Offer') ? `(Only a summary of the thread is available, not the emails themselves.)\n${summary}` : '');
    if (!conversation && nudges === 0) continue; // nothing at all to go on for the first, thread-aware follow-up: wait
    const what = st.quotedFor || g('Deliverables') || 'the collaboration';
    // Follow-ups 2 and 3 are short check-ins: ready-made text, no AI
    const contact = g('Contact Name') || nameFromEmail(g('Brand Email')) || '';
    const template = nudges >= 1 ? readyNudge({ nudge: nudges + 1, brand: g('Brand'), name: contact, leadId: p.id, creator: g('Creator') || 'Chris' }) : null;
    await draftLeadEmail({ template, kind: 'Lead follow-up', action: 'nudge', d: { price: lockIn ? price : null, what, lockIn, rate: st.ask }, leadId: p.id, pseudo: pseudoOf(g),
      extra: { conversation: conversation.slice(0, 7000), contact_name: g('Contact Name') || nameFromEmail(g('Brand Email')) || undefined, our_rate_usd: legacy ? undefined : usd(st.ask), mention_no_price: legacy || undefined, days_waiting: Math.round(days), nudge_number: nudges + 1, lock_in_this_week: lockIn, usual_price_usd: lockIn ? usd(st.ask) : undefined },
      why: `${g('Brand')}: quiet ${Math.round(days)} days, nudge ${nudges + 1} of ${MAX_NUDGES}${lockIn ? `, lock-in offer ${usd(price)} (from ${usd(st.ask)}) if they confirm this week` : legacy ? ', no price mentioned (quoted by hand before the PM)' : `, our rate ${usd(st.ask)} stands`}${legacy ? '' : ` [price:${Math.round(price)}]`}` });
    made.push(g('Brand'));
  }
  return made;
}

// HTML-only emails (agency newsletters like Sparkols' "Domo AI Project") arrive with no plain text: the AI then
// "can't determine" and skips a real offer. Read the HTML as text instead.
export function fillTextFromHtml(email) {
  if (String(email.text || '').trim().length >= 80 || !email.html) return email;
  const t = String(email.html).replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
  return t ? { ...email, text: t } : email;
}

// After the AI says "not a lead": the signs that it may still be a real paid deal. Then it is kept as a lead (the
// team decides) instead of disappearing. Missed in Nov: Arcads ($5,250 for 3 YouTube integrations, "not a brand
// deal"), Weglot's 2nd Faved partnership ("outreach"), Dreamina's templated offer ("spam"), Sparkols (unreadable).
export function maybeRealDeal(x, email, knownBrand = false) {
  const subj = String(email.subject || '');
  const latest = latestText(email.text || '');
  const sellsToCreator = x.not_lead_kind === 'job_or_service_pitch' && /\b(service|editing|editor|thumbnail|clips?|agency|seo|growth|audit|funnel|affiliate|commission|referral|course|template|workflow)\b/i.test(`${x.offer || ''}`);
  if (sellsToCreator || x.brand_refuses_paid) return null;
  if (knownBrand && x.not_lead_kind !== 'newsletter_or_notice') return 'a brand we already work with';
  if (/unable to determine|can.?t determine|requires html/i.test(x.offer || '')) return 'the AI could not read the email';
  const paidSubject = /\bpaid (collab|collaboration|sponsorship|partnership|promotion|campaign)|\bsponsorship (offer|opportunity)|\bsponsored (reel|video|post|integration)/i.test(subj);
  const fee = Number(x.budget_usd || x.brand_offer_usd || 0) >= 100 || /\$\s?\d[\d,]{2,}|\b\d[\d,]{2,}\s?(usd|dollars)\b/i.test(`${x.offer || ''} ${latest.slice(0, 1500)}`);
  const promo = /\b(integration|reel|video|short|tiktok|youtube|instagram|post|feature|promot|sponsor)/i.test(`${x.offer || ''} ${subj}`);
  if (x.not_lead_kind === 'spam' && !fee) return null;
  // A store's own sale email ("Black Friday: pay for one year, get two", MyDesigns, Nov 23/25/27) has prices and the word
  // "promotional", so it read as a paid fee for content and was kept as a lead three times. A newsletter or a sale with
  // no paid-collab subject and no word of a creator fee is never a deal.
  // creator/influencer/ambassador as whole words only: "CreatorRates" is a brand name, not a creator fee (Nov 27)
  // "...Black Friday deal to the creator" names who a sale is aimed at, not a creator being paid (MyDesigns, Nov 28)
  const feeText = `${x.offer || ''} ${subj}`.replace(/\b(?:to|towards?|at)\s+(?:the\s+|a\s+|you(?:\s+as\s+an?)?\s+|our\s+)?(?:creators?|influencers?)\b/gi, ' ');
  const creatorFee = /\b(sponsor|collab|partnership|(creators?|influencers?|ambassadors?)\b|your (rate|fee)|pay you|we.?ll pay|budget|compensat)/i.test(feeText);
  const storeSale = /\b(black friday|cyber monday|sale|discount|coupon|\d+\s?% off|off until|pay for (one|1) year|get (two|2)|subscription (deal|offer|promotion)|lifetime deal)\b/i.test(`${x.offer || ''} ${subj}`);
  if (!paidSubject && !creatorFee && (storeSale || x.not_lead_kind === 'newsletter_or_notice')) return null;
  if ((paidSubject && promo) || (fee && promo && x.not_lead_kind !== 'spam')) return 'it offers a paid fee for content';
  return null;
}

// A brand approving our script in the creator's own inbox (another Gmail thread than the deal's) never reached the deal
// flow, so the deal sat at Script Sent with "Waiting on us" and no tool-access email (system check Nov 10: Luma AI x Chris,
// Upendra wrote "Your script has been approved by the Luma team" only in Chris's inbox). Narrow on purpose: an explicit
// approval of the script, not a question about it and not a request for changes.
export function scriptApprovedIn(text) {
  const t = String(text || '').replace(/\s+/g, ' ').slice(0, 1500);
  if (!/\b(script|draft script|concept)\b[^.!?]{0,60}\b(has been|is|was|got|been)\s+(fully\s+)?approved\b|\bapproved (the|your) script\b|\bscript (is )?approved\b/i.test(t)) return false;
  // a question about the approval ("has the script been approved yet?") is not an approval
  if (/\bscript\b[^.!?]{0,60}\bapproved\b[^.!?]{0,40}\?/i.test(t)) return false;
  if (/\b(not (yet )?approved|before (it'?s|it is) approved|once (it'?s|it is) approved|changes|revis|feedback|edit(s)? (to|on) the script)\b/i.test(t)) return false;
  return true;
}
// An approval that comes with one line to say differently when filming ("Thanks for updating the script! When you record
// the final video, could you say 'I dragged it into Renoise AI Cutting Room' instead ... Everything else looks great.")
// never uses the word "approved", so scriptApprovedIn missed it: the deal sat at Script Sent with a generic "Waiting on
// us", the card stayed on 4.8- Script Changes and the line never reached the card (Renoise x Chris, Dec 16 08:49 UTC,
// only in Chris's inbox; afternoon system check). Narrow: the email names the script or version, says everything else
// is fine, and does not ask for another version back. Pure.
export function scriptOkWithFilmingLine(text) {
  const t = String(text || '').replace(/\s+/g, ' ').slice(0, 1500);
  if (!/\b(script|version)\b/i.test(t)) return false;
  if (!/\b(everything else|the rest(?: of it)?|all else)\s+(?:looks|is|sounds|seems)\s+(?:really |all )?(?:great|good|perfect|fine)\b/i.test(t)) return false;
  if (/\b(send|share)\s+(?:us\s+|over\s+|back\s+)*(?:the\s+|a\s+)?(?:revised|updated|new|final|amended)\s+(?:script|version|draft)\b|\bbefore (?:you )?(?:film|record|shoot)|\bfor (?:our |final )?(?:review|approval)\b|\?\s*$/i.test(t)) return false;
  return true;
}
const BEFORE_APPROVAL = ['', 'Inbound', 'Negotiating', 'Price Agreed', 'Signed', 'Brief Received', 'Script Sent'];

export async function handleLeadEmail(email) {
  email = fillTextFromHtml(email);
  const creator = email.creator || 'Chris';
  // An email in a creator's own inbox that belongs to a live deal's thread goes into that deal's word-for-word
  // conversation too, so the PM sees the whole story even when part of it never reached noocapcollab
  try {
    const all = await openDeals().catch(() => []);
    const ours = OUR_SIDE.test(String(email.from || ''));
    let d = all.find((x) => email.threadId && x.threadId === email.threadId);
    let byContact = !d && !ours ? dealByContact(all, email.from, creator, email.subject) : null;
    if (byContact && bulkMailFor(email, byContact.brand)) byContact = null; // newsletter from the deal's address (Weglot, Dec 9)
    d = d || byContact;
    // Contracts in the creator's own inbox were never looked for (Panda Security x Chris, Nov 4: unsigned for 9 days).
    // A brand's contract is saved to CONTRACTS with the file and announced; our signed copy going back closes it.
    try {
      const T = await import('./contracttrack.js');
      if (ours) { if (T.signedCopyIn(email)) await T.markSigned({ threadId: email.threadId, dealId: d?.id, at: email.date, how: `Signed copy sent from ${creator}'s inbox` }); }
      // Harsh, Nov 21: for now only contracts that reach noocapcollab are shared. A contract in a creator's own inbox
      // (Renoise via Noxinfluencer to Chris) is not saved, announced on Discord or sent to WhatsApp.
      else if (CREATOR_INBOX_CONTRACTS) {
        const I = await import('./inbox.js'); const c = await I.resolveContract(email);
        if (c) {
          const r = await T.recordContract({ email, contract: c, deal: d, brand: d?.brand, creator, inbox: `${creator} inbox` });
          const fresh = !email.date || (Date.now() - Date.parse(email.date)) / 36e5 <= 36;
          if (r?.created && fresh) await I.contractWhatsApp({ email, c, who: `${d?.brand || T.contractBrand(email) || 'A brand'} × ${creator}` });
        }
      }
    } catch (e) { console.error('contract (creator inbox)', e.message); }
    if (d) { const M = await import('./memory.js'); await M.appendTranscript(d, { who: ours ? `us (${creator}'s inbox)` : `brand (${email.from || ''})`, date: email.date, subject: email.subject, text: latestText(email.text || '') }); }
    // Found only by the sender's address: the deal flow never sees this email, so the deal records the brand wrote last
    // and hands it to Harsh's list ("Waiting on us"), instead of sitting on "waiting for the brand" (Hyper3D, Nov 9)
    if (byContact) {
      const at0 = emailISO(email);
      if (!byContact.lastBrand || Date.parse(at0) > Date.parse(byContact.lastBrand)) {
        const na = creatorInboxNextAction({ brand: byContact.brand, creator, at: at0, text: latestText(email.text || '') });
        await notion('PATCH', `/pages/${byContact.id}`, { properties: {
          'Last Brand Reply': { date: { start: at0 } },
          // Message ID stays the one in the deal's own thread, so replies from noocapcollab keep threading
          ...(na.needsCheck ? { 'Needs Check': { checkbox: true } } : {}),
          ...(na.nextAction ? { 'Next Action': { rich_text: rt(na.nextAction) } } : {}),
        } }).catch(() => {});
        await log({ event: `brand reply in ${creator}'s inbox: ${byContact.brand} × ${creator}`, outcome: 'Alert', email, details: `Matched the deal by the brand contact (another Gmail thread than the deal). ${na.needsCheck ? 'Deal set to Waiting on us.' : 'Payout notice: deal waits on the platform.'}`, area: 'Inboxes', source: 'Creator inbox', creator, deal: byContact }).catch(() => {});
      }
    }
    // A finished deal's brand inviting the creator to their next campaign in the creator's inbox is a new deal and Harsh's
    // yes or no, never a line in the finished deal's memory (Runway x Chris, Nov 11: "rerun the same campaign again for
    // November? Like for like" sat on the Invoiced deal as "waiting on brand"; rule 42, system check)
    if (d && !ours && ['Posted', 'Invoiced', 'Paid'].includes(d.stage || '')) {
      const I = await import('./inbox.js');
      if (I.campaignInviteIn(latestText(email.text || ''))) await I.openCampaignInquiry({ email, deal: d }).catch((e) => console.error('campaign invite (creator inbox)', e.message));
    }
    // The brand approved the script in the creator's inbox: the deal records it and the tool-access email goes out in the
    // deal's own thread, as it does when the approval reaches noocapcollab (Luma AI x Chris, Nov 10)
    const approvedText = latestText(email.text || '');
    const withLine = !scriptApprovedIn(approvedText) && scriptOkWithFilmingLine(approvedText);
    if (d && !ours && BEFORE_APPROVAL.includes(d.stage || '') && (scriptApprovedIn(approvedText) || withLine)) {
      await notion('PATCH', `/pages/${d.id}`, { properties: {
        'Deal Stage': { select: { name: 'Script Approved' } },
        'Script Approved Date': { date: { start: todayIST() } },
        'Needs Check': { checkbox: false },
        'Next Action': { rich_text: rt(`Script approved by ${d.brand} in ${creator}'s inbox on ${emailISO(email).slice(0, 10)}: film once their tool access arrives${withLine ? ', using the line they asked for (on the card)' : ''}`) },
      } }).catch(() => {});
      // The card goes to 6- To Film with the brand's own words on it, so the line they asked for reaches the shoot
      // (Renoise x Chris, Dec 16)
      const cardId = String(d.linkedVideo || '').match(/([0-9a-f]{32})(?:\?|$)/i)?.[1];
      if (cardId) {
        try {
          const { moveCardById } = await import('./intake.js');
          await moveCardById(cardId, 6, [4, 5]);
          if (withLine) await notion('PATCH', `/blocks/${cardId}/children`, { children: [{ object: 'block', type: 'callout', callout: { icon: { emoji: '✅' }, rich_text: rt(`Script approved by ${d.brand} on ${emailISO(email).slice(0, 10)}. Their note for filming: ${approvedText.slice(0, 1500)}`) } }] });
        } catch (e) { console.error('approval card move (creator inbox)', e.message); }
      }
      try { const I = await import('./inbox.js'); await I.askToolAccess(d, email); } catch (e) { console.error('tool access after creator-inbox approval', e.message); }
      await log({ event: `script approved in ${creator}'s inbox: ${d.brand} × ${creator}`, outcome: 'Changed', email, details: 'Deal moved to Script Approved, tool-access email drafted in the deal thread.', area: 'Inboxes', source: 'Creator inbox', creator, deal: d }).catch(() => {});
    }
  } catch { /* the lead is handled either way */ }
  const lg = (event, outcome, details, extra = {}) => log({ event, outcome, email, details, area: 'Inboxes', source: 'Creator inbox', creator, ...extra }).catch(() => {});
  const at = emailISO(email);
  await ensureSchema();
  if (await import('./watch.js').then((w) => w.bounceAlert(email, `${creator}'s inbox`)).catch(() => false)) return { action: 'skipped', why: 'bounce, announced on Discord' };
  if (await seen(email.messageId)) {
    // Already handled, but older leads may not have the conversation stored yet: keep it for follow-ups (no AI used)
    const known = await findLead(email.threadId).catch(() => null);
    if (known && (!plain(known.properties?.['Thread At']) || Date.parse(plain(known.properties?.['Thread At'])) < Date.parse(at))) await saveThread(known, email, at);
    return { action: 'skipped', why: 'already handled' };
  }
  // Our own team writing in the creator's inbox (noocapcollab, or the creator's own domains) is never a brand:
  // record it as our reply, never quote it
  if (!email.sent && OUR_SIDE.test(String(email.from || ''))) email.sent = true;
  let lead = await findLead(email.threadId);
  const get = (n) => plain(lead?.properties?.[n]); // reads whichever lead we end up with

  // Our side wrote (the team replying from the creator's inbox)
  if (email.sent && !lead) {
    // A quote or reply we sent where the brand's earlier emails are outside the window: still a lead, now waiting on them
    await retireAnswered({ threadId: email.threadId, at }).catch(() => []);
    // Our reply on a deal thread: nothing for the lead reader to learn, and no AI needed
    if (email.threadId && (await openDeals().catch(() => [])).some((d) => d.threadId && d.threadId === email.threadId)) return { action: 'recorded', why: 'our email on a deal thread' };
    const { x, usage } = await readLead(email, creator, true);
    const cost = costOf(usage);
    if (!x.is_lead) { await lg(`Lead · our email, not a deal: ${email.subject || ''}`, 'Skipped', x.offer || '', { usage, cost, side: 'ours' }); return { action: 'recorded', why: 'our email, not a lead' }; }
    const same = await findLeadByBrand(x.brand, creator);
    if (same) {
      const g2 = (n) => plain(same.properties?.[n]);
      const props = {};
      if (newer(at, g2('Last Our Email'))) props['Last Our Email'] = { date: { start: at } };
      if (['New offer', 'Negotiating'].includes(g2('Status')) && newer(at, g2('Last Brand Email'))) props.Status = { select: { name: 'Waiting on brand' } };
      if (Object.keys(props).length) await notion('PATCH', `/pages/${same.id}`, { properties: props });
      await saveThread(same, email, at);
      await retireAnswered({ leadId: same.id, at }).catch(() => []);
      await lg(`Lead · we replied (other thread): ${x.brand} × ${creator}`, 'Rule', 'Matched an existing lead for this brand', { usage, cost, side: 'ours' });
      return withLabel({ action: 'recorded', why: 'our email on an existing lead', status: props.Status?.select?.name || g2('Status') });
    }
    const tagged = /noocapcollab/i.test(`${email.to || ''} ${email.cc || ''}`);
    const props = {
      Brand: { title: rt(x.brand || threadSubject(email.subject) || 'Unknown brand') },
      Creator: { select: { name: creator } },
      Status: { select: { name: tagged ? 'Locked' : x.type === 'Affiliate' ? 'Affiliate only' : 'Waiting on brand' } },
      Type: { select: { name: x.type || 'Unclear' } },
      Offer: { rich_text: rt(x.offer) },
      'Next Step': { rich_text: rt(x.next_step) },
      'Brand Email': { email: addrOf(email.to) || null },
      'Thread ID': { rich_text: rt(email.threadId) },
      'Message ID': { rich_text: rt(email.messageId) },
      'Thread Subject': { rich_text: rt(threadSubject(email.subject)) },
      'Last Our Email': { date: { start: at } },
    };
    if (x.budget_usd) Object.assign(props, { 'Budget USD': { number: x.budget_usd }, 'Ask USD': { number: x.budget_usd }, 'Quoted USD': { number: x.budget_usd } }); // our own price, so negotiation and nudges carry on from it
    if (x.deliverables) props.Deliverables = { rich_text: rt(x.deliverables) };
    const plats = (x.platforms || []).filter((p) => PLATFORMS.includes(p));
    if (plats.length) props.Platforms = { multi_select: plats.map((name) => ({ name })) };
    await ensureSchema();
    const page = await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: DS.leads }, properties: props });
    await saveThread(page, email, at);
    clearCache();
    await lg(`Lead added from our email: ${x.brand || email.subject} × ${creator}`, 'Rule', `Waiting on brand · ${x.offer || ''}`, { usage, cost, side: 'ours' });
    return withLabel({ action: 'filed', lead: page.url, status: props.Status.select.name });
  }
  if (email.sent) {
    if (lead) {
      const props = {};
      if (newer(at, get('Last Our Email'))) props['Last Our Email'] = { date: { start: at } };
      if (['New offer', 'Negotiating'].includes(get('Status')) && newer(at, get('Last Brand Email'))) props.Status = { select: { name: 'Waiting on brand' } };
      if (/^(Needs you|New brand)/i.test(get('Next Step') || '') && newer(at, get('Last Brand Email'))) props['Next Step'] = { rich_text: rt(`Replied ${at.slice(0, 10)}, waiting on the brand`) };
      // Chris (or the team) said yes by hand and asked for the contract/brief with noocapcollab looped in: the lead is closed on our side
      const mine = latestText(email.text || '');
      const handed = isHandover(mine, email.to, email.cc);
      if (handed && !['Locked', 'Lost'].includes(get('Status'))) {
        const amt = [...mine.matchAll(/\$\s?(\d[\d,]*)/g)].map((m) => Number(m[1].replace(/,/g, ''))).filter((n) => n >= 100)[0];
        Object.assign(props, { Status: { select: { name: 'Locked' } }, 'Next Step': { rich_text: rt('Handed to noocapcollab: waiting for the brief') }, ...(amt ? { 'Agreed USD': { number: amt }, 'Ask USD': { number: amt } } : {}) });
      }
      if (Object.keys(props).length) await notion('PATCH', `/pages/${lead.id}`, { properties: props });
      await saveThread(lead, email, at);
    }
    // The same thread may already be a won deal (the lead turned into one): record our reply there too, or the
    // deal keeps showing the brand as waiting on us after we've answered
    if (email.threadId) {
      try {
        const deal = (await openDeals()).find((d) => d.threadId && d.threadId === email.threadId);
        if (deal && (!deal.lastOur || Date.parse(at) > Date.parse(deal.lastOur))) await notion('PATCH', `/pages/${deal.id}`, { properties: { 'Last Our Reply': { date: { start: istStamp(Date.parse(at)) } } } });
      } catch { /* recording only */ }
    }
    // Replied by hand (from Gmail or Chris's inbox): the draft waiting in Approvals for this thread is done
    const retired = await retireAnswered({ threadId: email.threadId, leadId: lead?.id, at }).catch(() => []);
    await lg(`Lead · we replied: ${email.subject || ''}`, 'Rule', `${lead ? 'Recorded our reply on the lead' : 'Our email, no lead for this thread'}${retired.length ? ` · removed ${retired.length} waiting draft(s) from Approvals, already answered` : ''}`, { side: 'ours' });
    const now = lead ? (['New offer', 'Negotiating'].includes(get('Status')) && newer(at, get('Last Brand Email')) ? 'Waiting on brand' : get('Status')) : null;
    return withLabel({ action: 'recorded', why: 'our email', status: now });
  }

  if (!lead) {
    const noise = obviousNoise(email);
    if (noise) { await lg(`Lead skipped (${noise}): ${email.subject || ''}`, 'Skipped', `From ${email.from || '?'}, no AI used`, { side: 'other' }); return { action: 'skipped', why: noise }; }
    const prior = await coldThreadKind(email.threadId);
    if (repeatColdThread(email, prior)) {
      await lg(`Lead skipped (${prior}): ${email.subject || ''}`, 'Skipped', `Another email in a thread the AI already filed as ${prior}, no AI used`, { side: 'other' });
      return { action: 'skipped', why: prior, label: PITCH_LABEL };
    }
  }

  // Already a deal (or closed): the brand-email reader handles it, so the lead reader doesn't pay to read it again.
  // Dreamina, CapCut and Readdy were each read twice per email this month (Nov 12 cost review)
  {
    const won = lead && ['Locked', 'Lost', 'Won'].includes(get('Status'));
    const dealOf = !won && email.threadId ? (await openDeals().catch(() => [])).find((d) => d.threadId && d.threadId === email.threadId) : null;
    const dealThread = !!dealOf;
    // The brand wrote only to the creator's inbox (noocapcollab not on it): the deal flow never sees it, so the deal is
    // flagged for a person, the way the Hyper3D and Luma emails were (no AI needed)
    if (dealOf && !/noocapcollab/i.test(`${email.to || ''} ${email.cc || ''}`) && (!dealOf.lastBrand || Date.parse(at) > Date.parse(dealOf.lastBrand))) {
      const na = creatorInboxNextAction({ brand: dealOf.brand, creator, at, text: latestText(email.text || '') });
      await notion('PATCH', `/pages/${dealOf.id}`, { properties: { 'Last Brand Reply': { date: { start: at } }, ...(na.needsCheck ? { 'Needs Check': { checkbox: true } } : {}), ...(na.needsCheck || na.nextAction ? { 'Next Action': { rich_text: rt(na.needsCheck ? `Waiting on us: ${dealOf.brand} wrote only to ${creator}'s inbox on ${at.slice(0, 10)}: "${latestText(email.text || '').replace(/\s+/g, ' ').slice(0, 160)}"` : na.nextAction) } } : {}) } }).catch(() => {});
    }
    if (won || dealThread) {
      if (lead && newer(at, get('Last Brand Email'))) await notion('PATCH', `/pages/${lead.id}`, { properties: { 'Last Brand Email': { date: { start: at } } } }).catch(() => {});
      if (lead) await saveThread(lead, email, at).catch(() => {});
      await lg(`Lead skipped (already a deal): ${email.subject || ''}`, 'Skipped', 'The brand-email reader handles deal threads, no AI used here', { side: 'other' });
      return { action: 'skipped', why: 'already a deal' };
    }
  }
  const card = await rateCard(creator);
  const { x, usage } = await readLead(email, creator, false, card.map((c) => c.item), !!lead);
  const cost = costOf(usage);
  if (!lead && x.is_lead) {
    lead = await findLeadByBrand(x.brand, creator);
    // Follow the newest thread for this brand
    if (lead && newer(at, plain(lead.properties?.['Last Brand Email']))) await notion('PATCH', `/pages/${lead.id}`, { properties: { 'Thread ID': { rich_text: rt(email.threadId) }, 'Thread Subject': { rich_text: rt(threadSubject(email.subject)) } } }).catch(() => {});
  }
  // Read from the email itself too, since the AI can misread a pitch (it filed Wizstar's "share your best rate" as a tool pitch)
  const asksRate = x.asks_rate || /(?:your|best|share|send)\b[^.?!\n]{0,50}\b(?:rates?|pricing|quotation|rate card)\b|\brate card\b|\bhow much\b/i.test(latestText(email.text || ''));
  if (!x.is_lead && asksRate && x.not_lead_kind !== 'spam' && /reel|tiktok|shorts|instagram|youtube|deliverable|campaign|collaborat|sponsor|promot/i.test(`${email.subject || ''} ${latestText(email.text || '')}`)) {
    x.is_lead = true;
    if (!x.type || x.type === 'Unclear') x.type = 'Paid offer';
    if (!lead) lead = await findLeadByBrand(x.brand, creator);
  }
  if (!x.is_lead && !lead) {
    // Second look before throwing it away: a brand we already work with, a named fee for content, or an email the
    // AI couldn't read stays as a lead (marked so the team can check it) instead of being skipped
    let known = false;
    try { const b = normBrand(x.brand); known = b.length >= 3 && (await openDeals({ withClosed: true })).some((d) => normBrand(d.brand) === b); } catch { /* no second look */ }
    const why = maybeRealDeal(x, email, known);
    if (why) {
      x.is_lead = true;
      if (!x.type || x.type === 'Unclear') x.type = 'Paid offer';
      x.other_questions = [`PM double-check: the AI first filed this as not a deal, kept because ${why}. Check it's real.`, x.other_questions].filter(Boolean).join(' · ');
      await lg(`Lead kept on second look (${why}): ${email.subject || ''}`, 'Alert', x.offer || '', { usage, cost, side: 'brand' });
      lead = await findLeadByBrand(x.brand, creator).catch(() => null);
    }
  }
  if (!x.is_lead && !lead) {
    const kind = x.not_lead_kind === 'job_or_service_pitch' ? 'outreach' : x.not_lead_kind === 'spam' ? 'spam' : null;
    await lg(`Lead skipped (${kind || 'not a brand deal'}): ${email.subject || ''}`, 'Skipped', x.offer || 'Not about a sponsorship', { usage, cost, side: 'other' });
    // Outreach (job applications, people selling services) and spam are ignored and moved to their own Gmail label
    return kind ? { action: 'skipped', why: kind, label: PITCH_LABEL } : { action: 'skipped', why: 'not a lead' };
  }

  const tagged = /noocapcollab/i.test(`${email.to || ''} ${email.cc || ''}`);
  let status = tagged ? 'Locked' : STATUS[x.stage] || (lead ? 'Negotiating' : 'New offer');
  // Affiliate or gifted offers are negotiated like any other: we answer with our paid rate
  if (lead && get('Status') === 'Needs approval' && !['Locked', 'Lost'].includes(status)) status = 'Needs approval'; // waiting on Harsh, don't re-ask
  // A brand writing back reopens a lead we were waiting on
  if (lead && status === 'New offer') status = 'Negotiating';
  // Never move a lead backwards because of an older email (emails can arrive out of order during catch-up)
  if (lead && ['Locked', 'Lost'].includes(get('Status')) && !newer(at, get('Last Brand Email'))) status = get('Status');
  // Already agreed and handed over: the brand writing again ("great, contract coming shortly") keeps it Locked, so the PM
  // never drafts a second closing email or re-opens the price. Only a clear "no" moves it on.
  if (lead && get('Status') === 'Locked' && status !== 'Lost') status = 'Locked';
  const oursLater = lead && get('Last Our Email') && Date.parse(get('Last Our Email')) > Date.parse(at);
  const oursLaterFlag = () => !!oursLater;
  if (oursLater && !['Locked', 'Lost'].includes(status)) status = get('Status') || 'Waiting on brand';

  const props = {
    Status: { select: { name: status } },
    Type: { select: { name: x.type || 'Unclear' } },
    Offer: { rich_text: rt(x.offer) },
    'Next Step': { rich_text: rt(x.next_step) },
  };
  if (!lead || newer(at, get('Last Brand Email'))) props['Last Brand Email'] = { date: { start: at } };
  // An older email only fills gaps; the newest email decides the price and next step
  const latest = !lead || newer(at, get('Last Brand Email')) && !oursLater;
  if (!latest) { delete props.Offer; delete props['Next Step']; delete props.Type; }
  if (x.budget_usd && (latest || !get('Budget USD'))) props['Budget USD'] = { number: x.budget_usd };
  if (x.deliverables && (latest || !get('Deliverables'))) props.Deliverables = { rich_text: rt(x.deliverables) };
  const plats = (x.platforms || []).filter((p) => PLATFORMS.includes(p));
  if (plats.length) props.Platforms = { multi_select: plats.map((name) => ({ name })) };
  if (status === 'Locked') {
    const deal = await matchDeal(x.brand, creator, email.from);
    if (deal) props.Deal = { relation: [{ id: deal.id }] };
  }

  let page;
  if (lead) {
    page = await notion('PATCH', `/pages/${lead.id}`, { properties: props });
  } else {
    Object.assign(props, {
      Brand: { title: rt(x.brand || threadSubject(email.subject) || 'Unknown brand') },
      Creator: { select: { name: creator } },
      'Brand Email': { email: addrOf(email.from) || null },
      'Thread ID': { rich_text: rt(email.threadId) },
      'Message ID': { rich_text: rt(email.messageId) },
      'Thread Subject': { rich_text: rt(threadSubject(email.subject)) },
    });
    page = await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: DS.leads }, properties: props });
  }
  await saveThread(lead || page, email, at);
  clearCache();
  // The creator's own inbox confirms who this brand contact is talking to: teach the Brand Contacts key
  if (x.brand) await import('./contacts.js').then((m) => m.learnContact({ from: email.from, brand: x.brand, creator })).catch(() => {});
  // Negotiate only on the newest, fresh brand email of a live paid lead
  let did = '';
  const fresh = (Date.now() - Date.parse(at)) / 36e5 <= 36;
  const isLatest = !oursLaterFlag() && (!lead || newer(at, get('Last Brand Email')));
  if (fresh && isLatest && !tagged && ['New offer', 'Negotiating', 'Waiting on brand', 'Affiliate only', 'Needs approval'].includes(status)) {
    const leadPage = lead ? await notion('GET', `/pages/${lead.id}`) : page;
    did = await negotiate({ email, x, leadPage, creator, usage, cost }).catch((e) => 'negotiation error: ' + String(e.message).slice(0, 120));
    // The Gmail label follows where the lead ended up after negotiating, so a sub-$1,000 offer lands in Deals/Lost, not Negotiating
    if (/^marked Lost/.test(did)) status = 'Lost';
    else if (/^asked Harsh to approve/.test(did)) status = 'Needs approval';
  } else if (isLatest && !tagged && ['New offer', 'Negotiating', 'Affiliate only'].includes(status)) {
    // An older email we won't answer (read during a catch-up): a lowball, gifted-only or affiliate-only offer is simply Lost
    const def = card.length ? defaultItem(card) : null;
    const lowLine = Math.max(def ? bands([{ c: def, qty: 1 }]).reject : 0, RULES.MIN_DEAL_USD);
    const noFee = !(x.brand_offer_usd > 0) && (x.brand_refuses_paid || ['Affiliate', 'Gifted'].includes(x.type));
    const lowball = x.brand_offer_usd > 0 && lowLine && x.brand_offer_usd < lowLine;
    if (noFee || lowball) {
      status = 'Lost';
      await notion('PATCH', `/pages/${page.id || lead.id}`, { properties: { Status: { select: { name: 'Lost' } }, 'Next Step': { rich_text: rt(noFee ? 'Lost: gifted / affiliate only, no fee' : `Lost: budget far below our rate (${usd(x.brand_offer_usd)})`) } } }).catch(() => {});
      did = 'marked Lost (old email, offer too low)';
    }
  }
  await lg(`Lead ${lead ? 'updated' : 'added'}: ${x.brand || email.subject} × ${creator}`, 'Rule', `${status} · ${x.offer || ''} · next: ${x.next_step || '?'}${did ? ' · ' + did : ''}`, { usage, cost, side: 'brand' });
  return withLabel({ action: lead ? 'updated' : 'filed', lead: page.url, status, did });
}

// For the dashboard: open leads grouped by status (watch-only view)
export async function leadsBoard({ days = 60 } = {}) {
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const r = await notion('POST', `/data_sources/${DS.leads}/query`, { page_size: 100, filter: { or: [{ property: 'Last Brand Email', date: { on_or_after: since } }, { property: 'Last Our Email', date: { on_or_after: since } }] }, sorts: [{ timestamp: 'last_edited_time', direction: 'descending' }] });
  const today = todayIST();
  const ago = (d) => (d ? Math.max(0, Math.round((Date.parse(today) - Date.parse(String(d).slice(0, 10))) / 864e5)) : null);
  const items = (r.results || []).map((p) => {
    const g = (n) => plain(p.properties?.[n]);
    const lastBrand = g('Last Brand Email'), lastOur = g('Last Our Email');
    const weOwe = lastBrand && (!lastOur || Date.parse(lastBrand) > Date.parse(lastOur));
    return { id: p.id, url: p.url, brand: g('Brand') || 'Brand', creator: g('Creator') || '?', status: g('Status') || 'New offer', type: g('Type'), offer: g('Offer') || '', budget: g('Budget USD'), next: g('Next Step') || '', weOwe, lastBrand, days: weOwe ? ago(lastBrand) : ago(lastOur), approval: g('Approval USD'), ask: g('Ask USD') || g('Quoted USD'), what: g('Quoted For') || g('Deliverables') || '' };
  });
  // No activity either way for more than 10 days: gone cold, counted but kept off the board (approvals still show)
  // Offers under the $1,000 minimum are never worked: kept off the board (and marked Lost the next time their email is read)
  const under = items.filter((i) => i.status !== 'Locked' && Number(i.budget || 0) > 0 && Number(i.budget) < RULES.MIN_DEAL_USD);
  for (const u of under) u.status = 'Under minimum';
  const cold = items.filter((i) => !['Needs approval', 'Under minimum'].includes(i.status) && (i.days ?? 0) > RULES.MAX_QUIET_DAYS);
  for (const c of cold) c.status = 'Gone cold';
  const cols = [
    { key: 'new', title: 'New offers', match: (s) => s === 'New offer' },
    { key: 'neg', title: 'Negotiating', match: (s) => s === 'Negotiating' },
    { key: 'wait', title: 'Waiting on brand', match: (s) => s === 'Waiting on brand' },
    { key: 'locked', title: 'Locked, handed over', match: (s) => s === 'Locked' },
  ];
  return {
    // Longest-waiting first, so the follow-ups that are most overdue sit on top
    columns: cols.map((c) => ({ key: c.key, title: c.title, items: items.filter((i) => c.match(i.status)).sort((a, b) => (b.days ?? 0) - (a.days ?? 0)) })),
    // Offers below our floor that wait for Harsh's yes or no
    approvals: items.filter((i) => i.status === 'Needs approval'),
    // Every brand email that came in over the last 2 days and what the PM made of it, newest first
    recent: items.filter((i) => i.lastBrand && Date.now() - Date.parse(i.lastBrand) < 48 * 36e5)
      .sort((a, b) => Date.parse(b.lastBrand) - Date.parse(a.lastBrand)).slice(0, 15)
      .map((i) => ({ id: i.id, url: i.url, brand: i.brand, creator: i.creator, status: i.status, next: i.next, at: i.lastBrand, weOwe: i.weOwe })),
    coldDays: RULES.MAX_QUIET_DAYS,
    affiliate: items.filter((i) => i.status === 'Affiliate only').length,
    cold: cold.length,
    under_min: under.length, min_usd: RULES.MIN_DEAL_USD,
    total: items.length,
  };
}

// The chat (dashboard or WhatsApp) writes an email for a creator-inbox lead, e.g. "follow up with ElevenLabs at $1,000".
// Any lead counts, Lost ones too (a lost lead can be reopened at a new price). The draft goes out from Chris's inbox in
// the brand's thread, waits in Approvals, and a price in it updates the lead's ask once it is sent.
export async function draftForLead({ brand, creator, kind = 'Lead follow-up', subject, body, price }) {
  const key = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const b = key(brand);
  if (b.length < 3) return { error: 'Give at least 3 letters of the brand name' };
  const res = await notion('POST', `/data_sources/${DS.leads}/query`, { page_size: 100, sorts: [{ timestamp: 'last_edited_time', direction: 'descending' }] });
  let hits = (res.results || []).filter((p) => !p.in_trash).filter((p) => { const n = key(plain(p.properties?.Brand)); return n && (n.includes(b) || (n.length >= 3 && b.includes(n))); });
  if (creator) hits = hits.filter((p) => key(plain(p.properties?.Creator)).startsWith(key(creator).slice(0, 4)));
  if (!hits.length) return { not_found: true };
  const names = [...new Set(hits.map((p) => `${plain(p.properties?.Brand)} × ${plain(p.properties?.Creator) || 'Chris'}`))];
  if (names.length > 1) return { needs_choice: true, matches: names };
  const lp = hits[0];
  const g = (n) => plain(lp.properties?.[n]);
  const amount = Number(price || 0) || null;
  const r = await createDraft({
    kind, deal: pseudoOf(g), subject, body, sendFrom: g('Creator') || 'Chris', leadId: lp.id, notify: false,
    why: `${g('Brand')}: ${kind.toLowerCase()} drafted from chat${amount ? ' at ' + usd(amount) : ''}${amount ? ` [price:${Math.round(amount)}]` : ''}`,
  });
  await alertWa(r);
  const wasLost = ['Lost', 'Not a fit'].includes(g('Status'));
  await notion('PATCH', `/pages/${lp.id}`, { properties: {
    ...(wasLost ? { Status: { select: { name: 'Negotiating' } } } : {}),
    'Next Step': { rich_text: rt(`${kind}${amount ? ' at ' + usd(amount) : ''} waiting in Approvals${wasLost ? ' (reopened from ' + g('Status') + ')' : ''}`) },
  } }).catch(() => {});
  clearCache();
  return { drafted: true, lead: `${g('Brand')} × ${g('Creator') || 'Chris'}`, from: `${g('Creator') || 'Chris'}'s inbox`, to: g('Brand Email') || '(no brand email on the lead, add it in Approvals)', reopened: wasLost || undefined, note_for_you: 'Tell the user it is waiting in Approvals and is NOT sent yet.' };
}

// ---------- Pricing: is each creator's rate converting? ----------
// From every paid lead we quoted: how many brands said yes at our full rate, how many only after a discount, how many
// walked, and what brands come in with on their own. Per creator, against that creator's Rate Card list price, with a
// plain call: raise, hold, or look at the price. Nothing here is AI, it's counted from the Leads table.
const OPEN = ['New offer', 'Negotiating', 'Waiting on brand', 'Needs approval'];
export async function pricingStats({ days = 120 } = {}) {
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const rows = await queryAll(DS.leads, { timestamp: 'created_time', created_time: { on_or_after: since } }, { useCache: false });
  const cards = await queryAll(RATE_DS, undefined, { useCache: false }).catch(() => []);
  const listOf = {};
  for (const p of cards) {
    const g = (n) => plain(p.properties?.[n]);
    const c = g('Creator'); const list = Number(g('List USD') || g('Rate USD') || g('Price USD') || 0);
    if (!c || !list) continue;
    // The headline rate: the Default row, else short-form, else the cheapest
    const item = g('Deliverable') || ''; const cur = listOf[c];
    const better = !cur || (g('Default') === true && !cur.def) || (!cur.def && /short/i.test(item) && !/short/i.test(cur.item)) || (!cur.def && /short/i.test(item) === /short/i.test(cur.item) && list < cur.list);
    if (better) listOf[c] = { list, item, def: g('Default') === true };
  }
  const by = {};
  for (const p of rows) {
    const g = (n) => plain(p.properties?.[n]);
    const creator = g('Creator'); const status = g('Status') || 'New offer'; const type = g('Type') || '';
    if (!creator || type === 'Gifted') continue;
    const quoted = Number(g('Quoted USD') || 0); const agreed = Number(g('Agreed USD') || 0); const budget = Number(g('Budget USD') || 0);
    if (!quoted && status !== 'Locked') continue; // never got to a price
    const c = (by[creator] ||= { creator, list: listOf[creator]?.list || null, item: listOf[creator]?.item || '', quoted: 0, open: 0, full: 0, discount: 0, wonUnknown: 0, walked: 0, quiet: 0, freeOnly: 0, agreed: [], budgets: [], bands: {}, rows: [] });
    // Measured against the price we actually quoted this brand (the Rate Card price for what they asked for)
    const list = quoted || c.list;
    c.quoted++;
    let outcome;
    // A lead "waiting on brand" with nothing from either side for 3 weeks has gone quiet: brands rarely come back,
    // so it counts as a no (shown separately so it can be told apart from a real "too expensive")
    const lastAny = [g('Last Brand Email'), g('Last Our Email'), g('Thread At')].filter(Boolean).map((d) => String(d).slice(0, 10)).sort().pop();
    const quiet = OPEN.includes(status) && lastAny && (Date.now() - Date.parse(lastAny)) / 864e5 >= 21;
    if (status === 'Locked') {
      if (!agreed && !quoted) { c.wonUnknown++; outcome = 'yes (price not recorded)'; }
      else if ((agreed || quoted) >= list) { c.full++; outcome = 'yes at full rate'; }
      else { c.discount++; outcome = 'yes after discount'; }
      if (agreed || quoted) c.agreed.push(agreed || quoted);
    }
    else if (status === 'Affiliate only') { c.freeOnly++; outcome = 'wanted affiliate / free'; }
    else if (['Lost', 'Not a fit'].includes(status)) { c.walked++; outcome = 'walked'; }
    else if (quiet) { c.quiet++; outcome = 'went quiet (3+ weeks)'; }
    else { c.open++; outcome = 'still talking'; }
    if (budget >= 100 && budget !== quoted) c.budgets.push(budget);
    const band = quoted ? `$${Math.round(quoted / 100) * 100}` : '—';
    const b = (c.bands[band] ||= { band, yes: 0, no: 0, open: 0 });
    if (/yes/.test(outcome)) b.yes++; else if (outcome === 'still talking') b.open++; else b.no++;
    c.rows.push({ brand: g('Brand') || 'Brand', quoted, agreed: agreed || null, budget: budget && budget !== quoted ? budget : null, outcome, url: p.url });
  }
  const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
  const pct = (n, d) => (d ? Math.round((n / d) * 100) : null);
  const creators = Object.values(by).map((c) => {
    const won = c.full + c.discount + c.wonUnknown;
    const decided = won + c.walked + c.quiet + c.freeOnly;
    const priced = c.full + c.discount; // wins where we know the price
    const fullRate = pct(c.full, decided); const winRate = pct(won, decided);
    const brandMedian = med(c.budgets);
    let verdict, why;
    if (decided < 5) { verdict = 'Too early'; why = `Only ${decided} brand${decided === 1 ? ' has' : 's have'} decided so far. Keep the rate and check again after 5.`; }
    else if (fullRate >= 60) { verdict = 'Try raising'; why = `${fullRate}% say yes at the full rate, so there is room to test a higher price on new leads.`; }
    else if (winRate < 30 && brandMedian && c.list && brandMedian < c.list * 0.7) { verdict = 'Price looks high'; why = `Only ${winRate}% say yes, and brands usually come in around $${brandMedian.toLocaleString('en-US')}. Consider a lower list price or a smaller package.`; }
    else if (winRate < 30) { verdict = 'Watch'; why = `Only ${winRate}% say yes. Check whether the price or the fit is the reason before changing it.`; }
    else { verdict = 'Hold'; why = `${winRate}% say yes${fullRate != null ? ` (${fullRate}% at full rate)` : ''}. The rate is working.`; }
    return { creator: c.creator, list: c.list, item: c.item, quoted: c.quoted, open: c.open, decided, won, priced, full: c.full, discount: c.discount, wonUnknown: c.wonUnknown, walked: c.walked, quiet: c.quiet, freeOnly: c.freeOnly, fullRate, winRate, avgAgreed: c.agreed.length ? Math.round(c.agreed.reduce((a, b) => a + b, 0) / c.agreed.length) : null, brandMedian, verdict, why, bands: Object.values(c.bands).sort((a, b) => Number(a.band.replace(/\D/g, '')) - Number(b.band.replace(/\D/g, ''))), rows: c.rows.slice(0, 40) };
  }).sort((a, b) => b.quoted - a.quoted);
  const all = creators.reduce((t, c) => ({ quoted: t.quoted + c.quoted, decided: t.decided + c.decided, full: t.full + c.full, won: t.won + c.won, quiet: t.quiet + c.quiet, open: t.open + c.open }), { quoted: 0, decided: 0, full: 0, won: 0, quiet: 0, open: 0 });
  return { days, generated_at: new Date().toISOString(), totals: { ...all, winRate: pct(all.won, all.decided), fullRate: pct(all.full, all.decided) }, creators };
}
