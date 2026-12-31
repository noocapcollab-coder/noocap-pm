// Duplicate deals settle themselves (Harsh, Dec 18: "fix those things and make sure this won't happen again").
// Topview x Lindsay: one email conversation became two deals, BD-94 and BD-95. The system check spotted it on Nov 21,
// paused BD-95 and left a note for Harsh, but nothing finished the job: BD-94 got paid on Nov 30 while BD-95 kept
// saying "Waiting on us", stayed in Needs Check and showed $1,500 as unpaid in Agency HQ.
// Every hour this finds deals that are copies of another one and settles them: paused (nothing is sent from them),
// out of Needs Check, Status Done, a Next Action that points at the real deal, and the DUPLICATE note Agency HQ reads.
// A copy is a deal whose notes say "DUPLICATE of BD-x", or a second deal on the same email thread for the same brand
// and creator (the one with less on it is the copy). The real deal is never touched.
import { notion, queryAll, flatten, titleOf } from './notion.js';
import { DS } from './tools.js';
import { duplicateOf } from './dupnote.js';

const lc = (s) => String(s || '').toLowerCase();
const norm = (s) => lc(s).replace(/\b(ai|inc|llc|ltd|app|the|team|io|hq|co)\b/g, '').replace(/[^a-z0-9]+/g, '');
const STAGES = ['Inbound', 'Negotiating', 'Price Agreed', 'Signed', 'Brief Received', 'Script Sent', 'Script Approved', 'In Production', 'Submitted', 'Approved', 'Posted', 'Invoiced', 'Paid'];
const rank = (d) => STAGES.indexOf(d.stage) * 10 + (d.stripe ? 5 : 0) + (d.linkedVideo ? 3 : 0) + (d.paused ? -20 : 0);
// System check Dec 26 (afternoon): a deal opened for the next campaign inside an old thread ("Repeat campaign: new brief
// in the thread of the earlier ... deal", lib/briefs.js) is its own deal (rules 42 and 54), never a copy of the earlier
// one. Luma AI x Chris: the December deal BD-107 with its own open invoice INV-021 ($1,300, due Jan 21) was paused as a
// "duplicate" of the paid November deal BD-65 on Dec 24, so the December money had no live deal left to chase it.
// Any "Repeat campaign" note counts, not only lib/briefs.js's own wording: afternoon check Dec 29 (Luma AI x Lindsay
// BD-106) the morning check rewrote the note as "Repeat campaign: the December Luma campaign on the same thread as BD-92"
// and unpaused the deal, and the sweep paused it again at 05:10 UTC because "new brief" was missing. A deal holding its
// own Stripe invoice that the other deal does not hold is never a copy either (rule 54).
const repeatCampaign = (d) => /\bRepeat campaign\b/i.test(d.notes || '');
const invoiceIds = (d) => new Set(String(d.stripe || '').match(/\bin_[A-Za-z0-9]+/g) || []);
const ownInvoice = (copy, keeper) => { const k = invoiceIds(keeper); return [...invoiceIds(copy)].some((id) => !k.has(id)); };
const autoDupNote = (d) => /\bDUPLICATE of BD-?\d+ \(same email thread, settled by the PM/i.test(d.notes || '');
const settledNote = (d) => /^Duplicate of BD-\d+/.test(d.nextAction || '') && !d.needsCheck && d.paused && d.status === 'Done';

// Pure. deals: [{ id, num, brand, creator, stage, threadId, notes, paused, needsCheck, nextAction, status, stripe, linkedVideo }]
// Returns [{ copy, keeper }] for copies not settled yet.
export function duplicatesToSettle(deals) {
  const out = [];
  const byNum = new Map(deals.map((d) => [Number(d.num), d]));
  const taken = new Set();
  for (const d of deals) {
    const n = duplicateOf(d.notes);
    const k = n && byNum.get(n);
    // The sweep's own note is a guess: a repeat campaign or a deal holding its own invoice is never a copy (rule 54)
    if (k && autoDupNote(d) && (repeatCampaign(d) || ownInvoice(d, k))) continue;
    if (k && k.id !== d.id) { out.push({ copy: d, keeper: k }); taken.add(d.id); }
  }
  const groups = new Map();
  for (const d of deals) {
    if (!d.threadId || d.stage === 'Lost' || taken.has(d.id) || repeatCampaign(d)) continue;
    const key = `${d.threadId}|${norm(d.brand)}|${lc(d.creator)}`;
    groups.set(key, [...(groups.get(key) || []), d]);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const [keeper, ...copies] = [...g].sort((a, b) => rank(b) - rank(a) || Number(a.num) - Number(b.num));
    for (const c of copies) if (!ownInvoice(c, keeper)) out.push({ copy: c, keeper });
  }
  return out.filter((x) => !settledNote(x.copy) && x.keeper.stage !== 'Lost');
}

const rt = (s) => [{ type: 'text', text: { content: String(s).slice(0, 1900) } }];

export async function settleDuplicates({ dry = false } = {}) {
  const pages = await queryAll(DS.deals, undefined, { useCache: false });
  const deals = pages.map((p) => {
    const f = flatten(p);
    return { id: p.id, url: p.url, num: Number(String(f['Deal ID'] || '').replace(/\D/g, '')) || null, brand: f['Brand Name'] || titleOf(p), creator: f.Creator || '', stage: f['Deal Stage'] || '',
      threadId: f['Thread ID'] || '', notes: f.Notes || '', paused: f.Paused === true, needsCheck: f['Needs Check'] === true, nextAction: f['Next Action'] || '',
      status: f.Status || '', stripe: f['Stripe Invoices'] || f['Stripe Invoice ID'] || '', linkedVideo: f['Linked Video'] || '' };
  });
  const todo = duplicatesToSettle(deals);
  const done = [];
  for (const { copy, keeper } of todo) {
    const line = `Duplicate of BD-${keeper.num} (${keeper.stage}): nothing to do here, BD-${keeper.num} carries this deal`;
    done.push(`${copy.brand} × ${copy.creator}: BD-${copy.num} → BD-${keeper.num}`);
    if (dry) continue;
    const props = {
      Paused: { checkbox: true },
      'Needs Check': { checkbox: false },
      Status: { status: { name: 'Done' } },
      'Next Action': { rich_text: rt(line) },
    };
    if (!duplicateOf(copy.notes)) props.Notes = { rich_text: rt(`${copy.notes ? copy.notes + ' ' : ''}DUPLICATE of BD-${keeper.num} (same email thread, settled by the PM on ${new Date().toISOString().slice(0, 10)}).`) };
    await notion('PATCH', `/pages/${copy.id}`, { properties: props });
  }
  return done;
}
