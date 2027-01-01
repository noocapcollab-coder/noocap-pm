import { billState } from './billstate.js';
// PM · Deal memory. Every brand deal keeps a short running record of the whole conversation in its "Deal Memory"
// field: what was agreed, what has happened, and who owes the next move. It is updated on every email in the thread,
// ours and the brand's, and every draft and every email the PM reads is judged against it. Before this, the PM read
// each email on its own, which is how it lost track of things (OiiOii "not replied", Gamut, Kylon's billing details).
import { notion, plain } from './notion.js';
import { DS } from './tools.js';
import { claude, HAIKU } from './claude.js';

export const MEMORY_PROP = 'Deal Memory';
const MAX = 1800;
const LOG_DS = '4215bfda-0191-4e77-a40b-4c2d8b6e0d70';

// The field is created on the Deals database the first time it's needed
let ready = false;
async function ensureProp() {
  if (ready) return;
  const ds = await notion('GET', `/data_sources/${DS.deals}`);
  if (!ds.properties?.[MEMORY_PROP]) await notion('PATCH', `/data_sources/${DS.deals}`, { properties: { [MEMORY_PROP]: { rich_text: {} } } });
  ready = true;
}

const chunks = (s) => { const out = []; for (let i = 0; i < s.length; i += 1900) out.push({ type: 'text', text: { content: s.slice(i, i + 1900) } }); return out; };
const day = (t) => new Date((Number.isFinite(Date.parse(t)) ? Date.parse(t) : Date.now()) + 5.5 * 36e5).toISOString().slice(0, 10);

const RULES = `Keep a short running record of one brand deal for NOOCAP Media (an agency making sponsored videos for creators), so anyone can pick it up cold. Use exactly these four headings:
AGREED: rate, deliverables, usage rights, payment terms and any agreed dates. Only what both sides have confirmed.
HISTORY: one line per meaningful event, oldest first, each starting with its date (YYYY-MM-DD) and who acted (us / brand / creator). Keep at most 10 lines; merge or drop trivial ones (thank-yous, scheduling chatter).
BILLING: whether the brand has given billing details (company, invoice email, address) and invoice status. The invoice status follows the Stripe invoices in the deal fields (what was really invoiced and paid), never a payment split the brand once proposed: when the deal fields say it is paid in full, write that no balance is due. Write "not yet" if unknown.
OPEN NOW: what is pending after the latest message, and say plainly who owes the next move: "We owe:" or "Waiting on brand:". If nothing is pending, say so.
Rules: only facts stated in the emails or deal fields, never guesses. Keep it under ${MAX} characters. Plain text, no markdown, no em dashes.`;

// Lesson "Deal Memory billing follows the invoice actually paid, not the split the brand first proposed" (Manyfast x
// Duncan, Nov 26, afternoon check: INV-005 for the full $1,600 was paid on Nov 18, yet the record said "50 percent (750
// USD) paid; balance pending publication", which would bill the brand again after posting). The memory writer never saw
// the deal's Stripe invoices, only the brand's emails. Now it gets them, and a fully paid fee is said in plain words. Pure.
export function invoiceFacts(deal = {}) {
  const b = billState(deal);
  if (!b.list.length) return '';
  const lines = [`Stripe invoices: ${b.list.map((x) => `${x.part} ${x.amount ? '$' + x.amount + ' ' : ''}${x.status}`).join('; ')}`];
  if (b.paid > 0 && b.fee > 0 && b.paid >= b.fee) lines.push(`Paid in full ($${b.paid} of the $${b.fee} fee): no balance is due`);
  else if (b.paid > 0 && b.fee > 0) lines.push(`Paid so far: $${b.paid} of the $${b.fee} fee. Still owed: $${b.owedAfterPaid}. Never write that no balance is due`);
  return lines.join('\n');
}

function dealFacts(deal) {
  return [`Deal: ${deal.brand} x ${deal.creator || '?'}`, `Stage: ${deal.stage || '?'}`, deal.finalRate ? `Rate: ${deal.finalRate}` : '', invoiceFacts(deal),
    deal.deliverables ? `Deliverables: ${deal.deliverables}` : '', deal.paymentTerms ? `Payment terms: ${deal.paymentTerms}` : '',
    deal.billing ? 'Billing details: on file' : '', deal.nextAction ? `Next Action field: ${deal.nextAction}` : ''].filter(Boolean).join('\n');
}

async function save(deal, memory) {
  await ensureProp();
  await notion('PATCH', `/pages/${deal.id}`, { properties: { [MEMORY_PROP]: { rich_text: chunks(memory) } } });
  deal.memory = memory;
}

// ---------- the whole conversation, kept word for word on the deal page ----------
// The 1,800-character record above is a summary and summaries lose things (Polar's rate read $2,000 instead of $1,400).
// So every email in the deal (ours, the brand's, the creator team's) is also appended to the deal page itself, one
// paragraph per email, and the AI reads that full conversation whenever it judges an email or writes one.
const TX = '📨 ';
const rtx = (s) => { const out = []; const t = String(s); for (let i = 0; i < t.length && out.length < 20; i += 1900) out.push({ type: 'text', text: { content: t.slice(i, i + 1900) } }); return out; };
export function transcriptLine({ who, date, subject, text }) {
  const body = String(text || '').replace(/\r/g, '').replace(/<br\s*\/?>/gi, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 6000);
  return `${TX}${day(date)} · ${who} · ${String(subject || '').slice(0, 120)}\n${body}`;
}
// System check Nov 16 (ZenBusiness x Lindsay): Natalie Swanson sent the latest notes, but the follow-up went To Ronnie
// (the deal's Brand Email) and greeted "Hi there". The newest brand-side sender in the deal's own conversation is who a
// follow-up answers. Pure: takes the transcript text, returns that address (or '').
export function latestBrandSender(transcript) {
  let last = '';
  for (const m of String(transcript || '').matchAll(/📨 \S+ · brand \(([^\n]*?)\\?<([\w.+-]+@[\w.-]+\.\w+)>/g)) last = m[2].toLowerCase();
  return last;
}
export async function pageLines(pageId) {
  const lines = []; let cursor;
  do {
    const r = await notion('GET', `/blocks/${pageId}/children?page_size=100${cursor ? '&start_cursor=' + cursor : ''}`);
    for (const b of r.results || []) if (b.type === 'paragraph') { const t = (b.paragraph.rich_text || []).map((x) => x.plain_text || x.text?.content || '').join(''); if (t.startsWith(TX)) lines.push(t); }
    cursor = r.has_more ? r.next_cursor : null;
  } while (cursor && lines.length < 400);
  return lines;
}
export async function appendTranscript(deal, entry) {
  if (!deal?.id || !String(entry.text || '').trim()) return false;
  const line = transcriptLine(entry);
  const head = line.split('\n')[0];
  const have = await pageLines(deal.id).catch(() => []);
  // The same email can arrive twice (catch-up sweeps, duplicate deliveries): keep one copy
  if (have.some((l) => l.split('\n')[0] === head && l.slice(0, 300) === line.slice(0, 300))) return false;
  await notion('PATCH', `/blocks/${deal.id}/children`, { children: [{ object: 'block', type: 'paragraph', paragraph: { rich_text: rtx(line) } }] });
  return true;
}
// The conversation as text, newest kept when it is too long for one read
export async function readTranscript(dealId, maxChars = 20000) {
  if (!dealId) return '';
  const lines = await pageLines(dealId).catch(() => []);
  let out = '';
  for (let i = lines.length - 1; i >= 0; i--) { if (out.length + lines[i].length > maxChars) break; out = lines[i] + '\n\n' + out; }
  return out.trim();
}

// Every email with this brand for this creator, across all their deals. One thread often carries two bookings and the PM
// files each email on one of them: Chris's "We've recovered the payment" (Dec 16) sat on Runway's second booking, so the
// reminders for the first one never saw it (Runway x Chris, Dec 28). Deals count when they share the Gmail thread, or the
// creator and the brand contact. Falls back to the deal's own conversation.
export function mergeTranscripts(pages, maxChars = 20000) {
  const seen = new Set(); const all = [];
  for (const lines of pages) for (const l of lines) {
    const key = l.replace(/\s+/g, ' ').slice(0, 260);
    if (seen.has(key)) continue;
    seen.add(key); all.push({ l, d: (l.match(/^\S+\s*(\d{4}-\d{2}-\d{2})/) || [])[1] || '', n: all.length });
  }
  all.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.n - b.n));
  let out = '';
  for (let i = all.length - 1; i >= 0; i--) { if (out.length + all[i].l.length > maxChars) break; out = all[i].l + '\n\n' + out; }
  return out.trim();
}
export async function readBrandTranscript(deal, maxChars = 20000) {
  if (!deal?.id) return '';
  const or = [];
  if (deal.threadId) or.push({ property: 'Thread ID', rich_text: { equals: deal.threadId } });
  const ids = new Set([deal.id]);
  try {
    const page = await notion('GET', `/pages/${deal.id}`);
    const contact = plain(page.properties?.['Brand Email']);
    const brand = plain(page.properties?.['Brand Name']);
    if (contact && deal.creator) or.push({ and: [{ property: 'Creator', select: { equals: deal.creator } }, { property: 'Brand Name', title: { equals: brand } }] });
    if (or.length) {
      const r = await notion('POST', `/data_sources/${DS.deals}/query`, { page_size: 10, filter: or.length > 1 ? { or } : or[0] });
      for (const p of r.results || []) if (plain(p.properties?.Creator) === deal.creator) ids.add(p.id);
    }
  } catch (e) { console.error('brand transcript', e.message); }
  const pages = [];
  for (const id of ids) pages.push(await pageLines(id).catch(() => []));
  return mergeTranscripts(pages, maxChars);
}

// What our own side already said that makes a payment reminder wrong: the money arrived, or our last reminder was taken
// back ("Please ignore my previous email", Runway x Chris, Dec 23). A half payment is not the whole one. Pure.
export function chaseTakenBack(convo, invoiceSent = '') {
  const since = String(invoiceSent || '').slice(0, 10);
  const ms = String(convo || '').split(/(?=^📨 )/m).map((t) => ({ d: (t.match(/^📨 (\S+)/) || [])[1] || '', who: (t.match(/^📨 \S+ · ([^\n·]+)/) || [])[1] || '', body: t.split('\n').slice(1).join(' ').split(/\bOn \w{3}, \w{3} \d/)[0].replace(/\s+/g, ' ') }))
    .filter((m) => m.d && (!since || m.d >= since) && !/^brand/i.test(m.who.trim()));
  let hit = '';
  ms.forEach((m, i) => {
    if (/\b(?:recovered|received|got)\s+(?:the|your|this)\s+(?:full\s+)?payment\b|\bpayment (?:has|was) (?:been )?(?:received|recovered)\b/i.test(m.body)
      && !/\b(?:not|haven'?t|hasn'?t|once|when|until|if|as soon as|first|second|upfront|initial|partial|half|remaining|balance)\b[^.?!]{0,60}\b(?:payment|received|recovered)\b|\bpayment\b[^.?!]{0,40}\b(?:first|upfront|half)\b/i.test(m.body)) hit = `our side told them on ${m.d} that the payment was received`;
    if (/\b(?:ignore|disregard) (?:my|our|the) (?:previous|last|earlier) (?:email|message|mail|reminder)\b/i.test(m.body) && i > 0 && /\b(?:invoice|payment)\b/i.test(ms[i - 1].body)) hit = `we took our last payment reminder back on ${m.d}`;
  });
  return hit;
}

// Nothing a deal record needs: short, no link, no number, no date, no question
// System check Dec 6 (Median.co x Duncan): Hamad's 150-character "we've decided not to move forward with this
// partnership" counted as trivial, so the record kept "Waiting on brand: to send the contract" after the brand had
// walked away. A short email that ends, pauses or cancels the deal always rebuilds the record.
const DEAL_TURN = /not (?:to )?(?:move|moving|go|going) (?:forward|ahead)|decided (?:not|to (?:pass|cancel|stop|end|pause|go with))|cancel|withdraw|no longer|not proceed|won'?t (?:be )?(?:proceed|mov|go)|will not (?:be )?(?:proceed|mov|go)|pass on this|declin|put (?:this|it|the \w+) on hold|on hold|pause|terminat|end (?:the|this|our) (?:partnership|collaboration|campaign|deal)/i;
// The brand says it is walking away from the deal ("we've decided not to move forward with this partnership")
export function brandWalkedAway(text) {
  const t = String(text || '').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ');
  return /(?:decided|decide|have to|had to|going to|will|would like to) (?:not (?:to )?(?:move|go|proceed)|cancel|pass on)|not (?:to )?(?:move|moving|go|going) (?:forward|ahead)|(?:won'?t|not) be (?:moving|going) (?:forward|ahead)|no longer (?:moving forward|interested|proceeding)|cancel(?:l?ing)? (?:this|the|our) (?:partnership|collaboration|campaign|deal)/i.test(t)
    // Bug hunter, Dec 7 (Tripo 3D x Valeri): "we weren't able to successfully move forward with the collaboration"
    || /(?:weren'?t|were not|wasn'?t|was not|aren'?t|are not|unable|not able|won'?t be able|will not be able|couldn'?t|could not|can'?t|cannot)(?: be)?(?: able)? to (?:\w+ )?(?:move (?:forward|ahead)|go (?:forward|ahead)|proceed(?! with (?:the |your |our )?(?:payment|invoice|transfer)))/i.test(t)
    || /(?:decided|chose|choose|going|will) to go (?:with|in) (?:another|a different) (?:creator|influencer|direction|partner)|(?:decided|chose) to go with someone else/i.test(t)
    // System check Dec 10 (Panda Security x Valeri, BD-32): Camila wrote "the client has decided not to approve his
    // profile in this occasion" and the deal kept "Waiting for the brand to share the creative brief" with a chase due
    // Dec 13 and no word to Harsh. A client turning down the creator (profile not approved or not selected) ends the deal
    // just as "not moving forward" does. A script, video or cut they won't approve as it stands is changes, not this.
    || /(?:decided|chose|choose|opted) (?:not to|to not) (?:approve|select|choose|include|book|hire|work with|go (?:ahead )?with|move ahead with) (?:his|her|their|your|the|this|our|you|him|them)\b(?! (?:script|video|cut|draft|edit|version|caption|thumbnail|changes?)\b)/i.test(t)
    || /\b(?:profile|application|creator|you|he|she|they) (?:was|were|has|have|is|are) not (?:been )?(?:approved|selected|chosen|shortlisted)\b|\b(?:wasn'?t|weren'?t|hasn'?t been|haven'?t been) (?:approved|selected|chosen|shortlisted) (?:for|by|this time|on this)/i.test(t)
    // System check Jan 1 (HighLevel x Lindsay, BD-117): Sophia's "We can't get close to your rate on this campaign, so we'll
    // leave it here for this round" was not seen as a decline, and the creator-inbox copy set "Waiting on us" on the deal
    || /\b(?:we'?ll|we will|let'?s|we'?re going to|we have to|we'?ll have to) (?:leave|park|end) (?:it|things) (?:here|there)\b/i.test(t)
    || /\b(?:can'?t|cannot|can not|couldn'?t|could not|won'?t be able to|are unable to|aren'?t able to) (?:get close to|come close to|meet|match|stretch to|go up to) (?:your|the|his|her|their|lindsay'?s|that) (?:quoted )?(?:rate|budget|price|fee|ask)\b[^.]{0,80}\b(?:so|and)\b[^.]{0,40}\b(?:pass|leave it|step back|not (?:move|go|proceed))/i.test(t);
}
export function isTrivial(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (DEAL_TURN.test(t)) return false;
  return t.length < 160 && !/https?:\/\/|\d|\?|invoice|paid|payment|approve|change|feedback|brief|script|contract|access|link/i.test(t);
}

// One email (ours, the brand's or the creator's team's) folded into the deal's record
export async function rememberEmail(deal, { who, date, subject, text }) {
  if (!deal?.id || !String(text || '').trim()) return null;
  await appendTranscript(deal, { who, date, subject, text }).catch((e) => console.error('transcript', e.message));
  // A one-line email with nothing in it ("Thanks!", "Received, will review") is kept word for word above, but the
  // record isn't rebuilt for it: that AI call was most of this job's cost (Nov 12 cost review)
  if (isTrivial(text) && deal.memory) return deal.memory;
  const convo = await readTranscript(deal.id, 9000).catch(() => '');
  const out = await claude({
    _job: 'memory',
    model: HAIKU,
    max_tokens: 900,
    system: RULES,
    messages: [{ role: 'user', content: `${dealFacts(deal)}\n\nThe deal fields above win over anything else for the rate and deliverables.\n${convo ? `\nThe whole conversation so far, word for word (rebuild the record from this, not only from the old record):\n${convo}\n` : ''}\nRecord so far:\n${deal.memory || '(empty, start one)'}\n\nNew email (${day(date)}, from ${who})\nSubject: ${subject || ''}\n${String(text).slice(0, 6000)}\n\nReturn the full updated record only.` }],
  });
  const memory = (out.content || []).map((c) => c.text || '').join('').trim().replace(/[—–]/g, ',').slice(0, MAX);
  if (memory.length > 40) await save(deal, memory);
  return memory;
}

// A deal that has no record yet gets one built from what the PM has already logged about it
export async function seedFromLog(deal) {
  const r = await notion('POST', `/data_sources/${LOG_DS}/query`, { page_size: 40, filter: { property: 'Deal', relation: { contains: deal.id } }, sorts: [{ timestamp: 'created_time', direction: 'ascending' }] });
  const lines = (r.results || []).map((p) => {
    const t = Object.values(p.properties || {}).find((x) => x.type === 'title');
    return `${day(p.created_time)} ${plain(t) || ''} :: ${(plain(p.properties?.Details) || '').slice(0, 400)}`;
  }).filter((l) => l.length > 14);
  const out = await claude({
    _job: 'memory-seed',
    model: HAIKU,
    max_tokens: 900,
    system: RULES,
    messages: [{ role: 'user', content: `${dealFacts(deal)}\n\nThe PM's log of this deal so far (oldest first):\n${lines.join('\n').slice(0, 9000) || '(no log entries)'}\n\nWrite the record. The log only has short notes, so when something is not in it write "not known yet" instead of guessing, and in OPEN NOW only name a next move the log clearly shows; otherwise write "not known yet, fills in from the next email". Return the record only.` }],
  });
  let memory = (out.content || []).map((c) => c.text || '').join('').trim().replace(/[—–]/g, ',').slice(0, MAX);
  // Always save something: an empty record made the heartbeat pay to build the same deal's record again every run
  if (memory.length <= 40) memory = 'AGREED: not known yet\n\nHISTORY: not known yet\n\nBILLING: not yet\n\nOPEN NOW: not known yet, fills in from the next email';
  await save(deal, memory);
  return memory;
}

// Heartbeat helper: a few open deals without a record get one each run, so every live deal has one within a day
export async function seedMissing(deals, limit = 3) {
  const todo = deals.filter((d) => !d.memory && !['Paid', 'Lost'].includes(d.stage)).slice(0, limit);
  let done = 0;
  for (const d of todo) { try { if (await seedFromLog(d)) done++; } catch { /* next run */ } }
  return { done, left: deals.filter((d) => !d.memory && !['Paid', 'Lost'].includes(d.stage)).length - done };
}

// The agreed rate written in a deal's memory ("AGREED: Rate USD 1,000; ...", "AGREED: Rate: $1,300"), or null.
// A deal opened from a loop-in, where the creator agreed the price before NOOCAP was copied in, never gets a
// price_agreed email, so Final Rate USD stayed empty until invoicing (Renoise x Chris, Dec 8: $1,000 in the memory,
// nothing on the deal, a blank on Chris's earnings page). Only a rate with no "or" / range / per-unit wording counts. Pure.
export function agreedRate(memory) {
  const t = String(memory || '').replace(/\\/g, '').replace(/<br\s*\/?>/gi, '\n');
  const line = (t.match(/AGREED:([^\n]*(?:\n(?!\s*(?:HISTORY|BILLING|OPEN NOW)\b)[^\n]*)*)/i) || [])[1] || '';
  const m = line.match(/\brate\b\s*(?:is|of)?[:\s]*(?:USD|US\$)?\s*\$?\s*(\d{1,3}(?:,\d{3})+|\d{2,6})(?:\.\d+)?(?!\s*(?:-|–|to|or|\/|per)\s*\$?\d)/i);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  return n >= 50 && n <= 500000 ? n : null;
}
