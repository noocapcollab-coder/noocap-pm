// Money chase: who to invoice, who owes us, which brands went quiet, which cuts to collect.
// Source of truth is what the team actually uses: SPONSOR cards on the creator boards + Sponsor Video Revenue,
// plus the Brand Deals table for email back-and-forth. No AI calls.
//
// Flow per sponsor video:  12- Posted  ->  revenue row created (bot)  ->  Invoice Sent date (creator sends it,
// team ticks the date or the PM sees the invoice email)  ->  Paid  ->  Cut Collected.
import { notion, queryAll, flatten, clearCache } from './notion.js';
import { BOARDS, DS, todayIST, readVideo } from './tools.js';
import { openDeals, discord } from './briefs.js';
import { cutRule, cutPctFor } from './cut.js';

export const BACKLOG_FROM = '2026-09-01'; // posted sponsor videos before this are never auto-logged
const RECENT_DAYS = 30;                      // anything older than this is ignored everywhere (logging, digest, HQ)
// Creators whose sponsor deals NOOCAP doesn't handle: never logged, chased or listed
export const NOT_OUR_DEALS = []; // e.g. ['emtech'] to stop tracking a creator's sponsor money
const ours = (creator) => !NOT_OUR_DEALS.includes(String(creator || '').toLowerCase().replace(/[^a-z]/g, ''));
const recentFrom = (today) => { const d = new Date(Date.parse(today) - RECENT_DAYS * 864e5).toISOString().slice(0, 10); return d > BACKLOG_FROM ? d : BACKLOG_FROM; };
const QUIET_DAYS = 3;                        // brand counts as gone quiet after this many days
const CHASE_EVERY = 7;                       // unpaid invoice reminder at day 7, 14, 21
const MAX_REMINDERS = 3;
const MAX_CREATE_PER_RUN = 12;

const day = (d) => (d ? String(d).slice(0, 10) : null);
const daysSince = (d, today = todayIST()) => (d ? Math.floor((new Date(today) - new Date(day(d))) / 864e5) : null);
const bare = (id) => String(id || '').replace(/-/g, '').toLowerCase();
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const usd = (n) => (n ? '$' + Math.round(Number(n)).toLocaleString('en-US') : '');
const rt = (s) => [{ type: 'text', text: { content: String(s).slice(0, 1900) } }];

// "HIGGSFIELD - 4 AUG" -> "HIGGSFIELD", "LUMA 2 - TO BE POSTED BEFORE LUMA 1" -> "LUMA 2"
export const brandFromTitle = (t) => String(t || '').split(/\s[-–—|:]\s|\s\(/)[0].trim().slice(0, 60);
// "Luma AI × Brad" / "Polar x Valeri" -> "Luma AI" / "Polar": the creator is shown next to it anyway
export const cleanBrand = (b, creator) => {
  const c = String(creator || '').trim();
  let out = String(b || '').trim();
  if (c) out = out.replace(new RegExp(`\\s*[×x]\\s*${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'), '');
  return out.trim();
};
// "REPLO - 2" and "REPLO - 3" are two videos of one brand: label them apart so they don't look like a duplicate
export const videoLabel = (brand, title) => { const m = String(title || '').match(/[-–—#\s](\d{1,2})\s*$/); return m && brand && !new RegExp(`\\b${m[1]}\\s*$`).test(brand) ? `${brand} ${m[1]}` : brand; };
// A placeholder like $1 is not a real fee
export const realAmount = (n) => (Number(n) >= 20 ? Number(n) : null);

async function sponsorVideos() {
  const out = [];
  await Promise.all(BOARDS.map(async (b) => {
    let pages = [];
    try { pages = await queryAll(b.ds, undefined, { useCache: false }); } catch { return; }
    for (const page of pages) {
      const v = readVideo(page, b.creator);
      if (v.sponsor && v.stage === 'Posted' && ours(v.creator)) out.push(v);
    }
  }));
  return out;
}

async function revenueRows() {
  const pages = await queryAll(DS.revenue, undefined, { useCache: false });
  return pages.map((p) => ({ ...flatten(p), _id: p.id, _url: p.url }));
}

function findRow(rows, v) {
  const id = bare(v.id);
  return rows.find((r) => r['Video Link'] && bare(r['Video Link']).includes(id))
    || rows.find((r) => norm(r['Video Title']) === norm(v.title) && (!r.Creator || norm(r.Creator) === norm(v.creator)));
}

// Which deal an invoice row belongs to when the same brand x creator has several deals. The deal that already holds
// this invoice keeps it; a deal opened AFTER the invoice went out (a new campaign in the same thread) never gets it.
// Dreamina x Chris: the sync kept copying the October invoice ($3,000, Nov 1) onto BD-70, the Nov 8 new-campaign deal,
// after the Nov 8 check had cleaned it, and a chase for that money went out from it on Nov 10 (system check Nov 11).
export function invoiceDealFor(candidates = [], sentDay = '') {
  const day = String(sentDay || '').slice(0, 10);
  const holder = candidates.find((d) => String(d.invoiceSent || '').slice(0, 10) === day && day);
  if (holder) return holder;
  return candidates.find((d) => !d.created || !day || String(d.created).slice(0, 10) <= day) || null;
}

// The Invoiced/Paid deal that already billed this posted card, if any. A deal whose Linked Video is this very card
// decides it: when that deal has no invoice yet, the card is NOT billed, even if an older deal of the same brand x creator
// was invoiced. Luma AI x Chris #2 and Luma AI x Lindsay #2 (Dec 19): the December campaign cards were logged as
// "Already invoiced on the Luma AI deal" with the November invoice dates (Nov 27/28), so nobody was asked to invoice
// the new campaign and the rows looked 3 reminders old (system check night Dec 19).
const cardKey = (x) => (String(x || '').replace(/-/g, '').match(/([0-9a-f]{32})(?:[?#]|$)/i) || [])[1] || '';
const IN_PRODUCTION = /^(Signed|Brief Received|Script|In Production|Submitted|Approved|Posted)/i;
export function billedDealFor(deals = [], v = {}, k = '', nbkFn = (x) => String(x || '').toLowerCase()) {
  const me = cardKey(v.url) || cardKey(v.id);
  const mine = deals.filter((d) => norm(d.creator) === norm(v.creator));
  const own = me ? mine.find((d) => cardKey(d.linkedVideo) === me) : null;
  if (own) return ['Invoiced', 'Paid'].includes(own.stage) && own.invoiceSent ? own : null;
  if (!k || k.length < 3) return null;
  const same = mine.filter((d) => nbkFn(d.brand).length >= 3 && (k.startsWith(nbkFn(d.brand)) || nbkFn(d.brand).startsWith(k)));
  // The second video of a new campaign is linked to no deal. While that campaign's deal is in production and not invoiced
  // yet, the card is its video, never the older campaign's: Runway AI x Chris #2 (Dec 29) took October's invoice date and
  // its Dec 11 payment, so an unpaid $1,800 looked paid (Harsh, Jan 1)
  if (same.some((d) => IN_PRODUCTION.test(d.stage || '') && !d.invoiceSent && !d.paused)) return null;
  return same.filter((d) => ['Invoiced', 'Paid'].includes(d.stage) && d.invoiceSent).sort((x, y) => String(y.invoiceSent).localeCompare(String(x.invoiceSent)))[0] || null;
}

// Heartbeat step: every posted sponsor video gets a revenue row; new ones ping Discord right away.
// Also sends the 7/14/21-day unpaid reminders. Returns what it did.
export async function syncMoney() {
  const today = todayIST();
  const [videos, rows] = await Promise.all([sponsorVideos(), revenueRows()]);
  const created = [], pinged = [], reminded = [];

  // Clean-up of an earlier bug: rows the PM logged for cards with no POST DATE (old cards, not real posts) go to trash
  const noDate = new Set(videos.filter((v) => !v.post_date).map((v) => bare(v.id)));
  for (const r of rows) {
    if (!/^Logged by the PM/.test(r.Notes || '') || r.Paid === true || r['Invoice Sent']) continue;
    if (!ours(r.Creator)) { try { await notion('PATCH', `/pages/${r._id}`, { in_trash: true }); } catch { /* next run */ } continue; }
    const link = bare(r['Video Link']);
    if ([...noDate].some((id) => link.includes(id))) { try { await notion('PATCH', `/pages/${r._id}`, { in_trash: true }); } catch { /* next run */ } }
  }

  // Only cards with a real POST DATE in the last 30 days (a card with no date can't be told apart from an old one)
  const todo = videos.filter((v) => v.post_date && day(v.post_date) <= today && day(v.post_date) >= recentFrom(today) && !findRow(rows, v))
    .sort((a, b) => String(a.post_date).localeCompare(String(b.post_date)));
  const fresh = [];
  // A posted video whose brand deal is already Invoiced or Paid (the invoice went out before the card was logged,
  // e.g. Runway AI × Chris): the row starts with that date and nobody is asked for an invoice again
  const dealsNow = todo.length ? await openDeals({ withClosed: true }).catch(() => []) : [];
  const nbk = (x) => String(x || '').toLowerCase().replace(/\b(ai|inc|llc|ltd|app|the|team|io|hq)\b/g, '').replace(/[^a-z0-9]+/g, '');
  const billedDeal = (v) => billedDealFor(dealsNow, v, nbk(cleanBrand(brandFromTitle(v.title), v.creator)), nbk);
  for (const v of todo.slice(0, MAX_CREATE_PER_RUN)) {
    const posted = day(v.post_date);
    const props = {
      'Video Title': { title: rt(v.title) },
      'Video Link': { url: v.url },
      Creator: { select: { name: v.creator } },
      Brand: { rich_text: rt(brandFromTitle(v.title)) },
      'Posted Date': { date: { start: posted } },
      Paid: { checkbox: false },
      Notes: { rich_text: rt(`Logged by the PM when the video was posted (${today}). Tick Invoice Sent once ${v.creator} has invoiced the brand.`) },
    };
    if (v.rate) props['Amount USD'] = { number: v.rate };
    const billed = billedDeal(v);
    if (billed) {
      props['Invoice Sent'] = { date: { start: day(billed.invoiceSent) } };
      if (billed.stage === 'Paid') { props.Paid = { checkbox: true }; if (billed.paidDate) props['Payment Received'] = { date: { start: day(billed.paidDate) } }; }
      props.Notes = { rich_text: rt(`Logged by the PM when the video was posted (${today}). Already invoiced on the ${billed.brand} deal (${day(billed.invoiceSent)}).`) };
    }
    try {
      const page = await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: DS.revenue }, properties: props });
      created.push({ ...v, row: page.url });
      // Instant ping only for a card that was really just posted (post date and last edit in the last 2 days);
      // everything else shows up in the 9am digest instead
      const editedRecently = Date.now() - new Date(v.edited || 0).getTime() < 2 * 864e5;
      if (!billed && daysSince(posted, today) <= 2 && editedRecently) fresh.push({ ...v, row: page.url });
    } catch (e) { created.push({ ...v, error: String(e.message).slice(0, 120) }); }
  }
  // At most one message per run, however many were posted
  if (fresh.length === 1) {
    const v = fresh[0];
    await discord(`🧾 **${cleanBrand(brandFromTitle(v.title), v.creator)} × ${v.creator} · sponsor video posted${v.rate ? ' · ' + usd(v.rate) : ''}**\n• Ask ${v.creator} to send their invoice to noocapcollab. I'll draft the invoice email to the brand for you to approve\n→ [Open revenue row](${v.row})`, 'pm');
  } else if (fresh.length > 1) {
    await discord(`🧾 **${fresh.length} sponsor videos posted, ask the creators for their invoices**\n` + fresh.slice(0, 8).map((v) => `• ${cleanBrand(brandFromTitle(v.title), v.creator)} × ${v.creator}`).join('\n') + `\nSend them to noocapcollab and I'll draft the invoice emails to the brands.`, 'pm');
  }
  pinged.push(...fresh.map((v) => v.title));

  // Unpaid invoices. NOOCAP chases the brand itself: if the video has a brand deal with an email thread, make sure the
  // deal says Invoiced so the heartbeat drafts the payment-chase emails (day 7, 14, 21) for approval. Only invoices
  // with no deal to email from fall back to a Discord reminder to chase by hand.
  const deals = await openDeals({ withClosed: true }).catch(() => []);
  const nb = (x) => String(x || '').toLowerCase().replace(/\b(ai|inc|llc|ltd|app|the|team|io|hq)\b/g, '').replace(/[^a-z0-9]+/g, '');
  for (const r of rows) {
    if (!ours(r.Creator) || r.Paid === true || !r['Invoice Sent'] || day(r['Invoice Sent']) < recentFrom(today)) continue;
    const brandKey = nb(r.Brand || brandFromTitle(r['Video Title']));
    // "HOLO 1" / "HOLO 2" rows belong to the "Holo" deal
    const sameBrand = (d) => { const k = nb(d.brand); return k === brandKey || (k.length >= 3 && brandKey.startsWith(k) && /^\d*$/.test(brandKey.slice(k.length))); };
    const deal = brandKey && invoiceDealFor(deals.filter((d) => d.brandEmail && sameBrand(d) && norm(d.creator) === norm(r.Creator) && d.stage !== 'Lost'), day(r['Invoice Sent']));
    if (deal) {
      // A Paid deal with a newly invoiced, unpaid video is repeat business (HOLO 1 + HOLO 2 after HOLO): open it again
      const repeat = deal.stage === 'Paid' && (!deal.invoiceSent || day(r['Invoice Sent']) > String(deal.invoiceSent).slice(0, 10));
      if (repeat || !['Invoiced', 'Paid'].includes(deal.stage) || !deal.invoiceSent) {
        const p = { 'Invoice Sent Date': { date: { start: day(r['Invoice Sent']) } }, 'Next Action': { rich_text: [{ type: 'text', text: { content: 'Waiting for payment' } }] } };
        if (deal.stage !== 'Paid' || repeat) p['Deal Stage'] = { select: { name: 'Invoiced' } };
        if (repeat) { p['Paid Date'] = { date: null }; p['Follow-ups Sent'] = { number: 0 }; }
        // one invoice can cover several videos: the amount is every invoiced, unpaid row of this brand × creator
        const owed = rows.filter((x) => x.Paid !== true && x['Invoice Sent'] && norm(x.Creator) === norm(r.Creator) && nb(x.Brand || brandFromTitle(x['Video Title'])).startsWith(nb(deal.brand))).reduce((s2, x) => s2 + (Number(x['Amount USD']) || 0), 0);
        if (owed || r['Amount USD']) p['Invoice Amount'] = { number: owed || Number(r['Amount USD']) };
        Object.assign(deal, { stage: 'Invoiced', invoiceSent: day(r['Invoice Sent']) });
        try { await notion('PATCH', `/pages/${deal.id}`, { properties: p }); } catch { /* next run */ }
      }
      continue; // the heartbeat's payment chase takes it from here
    }
    const waited = daysSince(r['Invoice Sent'], today);
    const n = Number(r.Reminders || 0);
    if (n >= MAX_REMINDERS || waited < CHASE_EVERY * (n + 1)) continue;
    const brand = r.Brand || brandFromTitle(r['Video Title']);
    const last = n + 1 >= MAX_REMINDERS;
    await discord(`⏳ **${brand} × ${r.Creator || '?'} · unpaid ${waited}d${r['Amount USD'] ? ' · ' + usd(r['Amount USD']) : ''}**\n• Reminder ${n + 1}/${MAX_REMINDERS}: no brand email thread on file, so chase this one by hand${last ? '. Last reminder' : ''}\n→ [Open revenue row](${r._url})`, 'pm');
    try { await notion('PATCH', `/pages/${r._id}`, { properties: { Reminders: { number: n + 1 } } }); } catch { /* next run retries */ }
    reminded.push(brand);
  }

  if (created.length) clearCache();
  return { created: created.length, pinged, reminded, errors: created.filter((c) => c.error).map((c) => `${c.title}: ${c.error}`) };
}

// The video card behind a revenue row (its "Video Link"), with its status number, or null when there is no card to read
const cardCache = new Map();
async function cardOf(link) {
  const id = (String(link || '').match(/[0-9a-f]{32}/i) || [])[0];
  if (!id) return null;
  if (!cardCache.has(id)) cardCache.set(id, notion('GET', `/pages/${id}`).then((p) => { const v = readVideo(p, ''); return { n: parseInt(String(v.status), 10), post_date: v.post_date, archived: /^archive/i.test(String(v.status || '')) || !!p.archived || !!p.in_trash }; }).catch(() => null));
  const c = await cardCache.get(id);
  return c && (Number.isFinite(c.n) || c.archived) ? c : null;
}

// The four buckets, for the 9am digest and the HQ panel
export async function moneyChase() {
  cardCache.clear();
  const today = todayIST();
  const [rows, deals, cutPages] = await Promise.all([revenueRows(), openDeals().catch(() => []), queryAll(DS.cuts).catch(() => [])]);
  // NOOCAP only takes a cut from creators listed in Creator Cut (Chris and Emtech have none, Brad from January 2027)
  const cutPct = {};
  for (const p of cutPages) { const c = flatten(p); if (c.Creator && Number(c['Cut Percent']) > 0) cutPct[norm(c.Creator)] = cutRule(c); }
  // A revenue row without an amount borrows the rate from its brand deal (same creator, brand name in the row)
  const allDeals = await queryAll(DS.deals).catch(() => []);
  const bkey = (s) => String(s || '').toLowerCase().replace(/\b(ai|inc|llc|ltd|app|the|team|io|hq)\b/g, '').replace(/[^a-z0-9]+/g, '');
  const dealRates = allDeals.map((p) => { const f = flatten(p); return { creator: norm(f.Creator), brand: bkey(f['Brand Name']), rate: Number(f['Final Rate USD'] || f['Invoice Amount'] || 0) }; }).filter((d) => d.rate && d.brand.length >= 3);
  const rateFor = (r) => {
    const txt = bkey(`${r.Brand || ''} ${r['Video Title'] || ''}`);
    const hit = dealRates.find((d) => d.creator === norm(r.Creator) && txt.includes(d.brand));
    return hit ? hit.rate : null;
  };
  const item = (r, days, extra = {}) => { const brand = cleanBrand(r.Brand || brandFromTitle(r['Video Title']), r.Creator) || cleanBrand(brandFromTitle(r['Video Title']), r.Creator); return { creator: r.Creator || '?', brand, label: videoLabel(brand, r['Video Title']), video: r['Video Title'], amount: realAmount(r['Amount USD']) || rateFor(r), days: days == null ? days : Math.max(0, days), url: r._url, rev: r._id || null, posted: day(r['Posted Date']) || null, ...extra }; };

  const needsInvoice = [], awaitingPayment = [], cutPending = [];
  for (const r of rows) {
    if (!ours(r.Creator)) continue;
    const posted = day(r['Posted Date']) || day(r._created);
    // Only the last 30 days count. Older rows are history, not something to chase.
    const from = recentFrom(today);
    if (r.Paid === true) {
      const paidOn = day(r['Payment Received']) || posted;
      const pct = cutPctFor(cutPct[norm(r.Creator)], { dates: [posted] });
      if (pct && r['Cut Collected'] !== true && paidOn >= from) {
        const it = item(r, daysSince(paidOn, today));
        cutPending.push({ ...it, amount: it.amount ? Math.round(it.amount * pct) / 100 : null, cut_percent: pct });
      }
      continue;
    }
    if (r['Invoice Sent']) { if (day(r['Invoice Sent']) >= from) awaitingPayment.push(item(r, daysSince(r['Invoice Sent'], today), { invoiced: day(r['Invoice Sent']) })); }
    else {
      // Marked on the Invoices page as handled elsewhere (WhatsApp deals, paid through another tool): never chase it
      if (r['Skip Invoicing'] === true) continue;
      // An invoice is only due once the video is actually live. The video card decides: still in review or editing means
      // not yet, whatever date the revenue row has. With no card to check, the row needs a real Posted Date.
      const card = await cardOf(r['Video Link']);
      if (card?.archived) continue; // an Archived card is off the dashboard (Harsh, Nov 15)
      if (card && card.n !== 12) continue;
      const live = day(r['Posted Date']) || (card ? day(card.post_date) || posted : null);
      if (live && live >= from) needsInvoice.push(item(r, daysSince(live, today), { posted: live }));
    }
  }

  // Brand deals: we spoke last and the brand has gone quiet, or they spoke last and we haven't answered
  const quiet = [], replyNeeded = [];
  for (const d of deals) {
    if (d.paused || /^(Paid|Lost)$/.test(d.stage || '') || !ours(d.creator)) continue;
    const lastOur = [d.lastOur, d.scriptSent, d.linksSent, d.invoiceSent, d.confirmed].map(day).filter(Boolean).sort().pop() || null;
    const theirs = day(d.lastBrand);
    const base = { creator: d.creator || '?', brand: d.brand, stage: d.stage || 'no stage', url: d.url };
    if (Math.max(daysSince(lastOur, today) ?? 999, daysSince(theirs, today) ?? 999) > RECENT_DAYS && !(lastOur && daysSince(lastOur, today) <= RECENT_DAYS) && !(theirs && daysSince(theirs, today) <= RECENT_DAYS)) continue; // dead thread
    if (lastOur && (!theirs || theirs <= lastOur) && daysSince(lastOur, today) >= QUIET_DAYS) quiet.push({ ...base, days: daysSince(lastOur, today), follow_ups: d.followUps });
    else if (theirs && (!lastOur || theirs > lastOur) && daysSince(theirs, today) >= 1) replyNeeded.push({ ...base, days: daysSince(theirs, today) });
  }

  const byDays = (a, b) => (b.days ?? 0) - (a.days ?? 0);
  const sum = (xs) => xs.reduce((n, x) => n + (x.amount || 0), 0);
  [needsInvoice, awaitingPayment, cutPending, quiet, replyNeeded].forEach((xs) => xs.sort(byDays));
  return {
    today,
    needs_invoice: needsInvoice, awaiting_payment: awaitingPayment, cut_pending: cutPending, quiet, reply_needed: replyNeeded,
    totals: { needs_invoice_usd: sum(needsInvoice), awaiting_usd: sum(awaitingPayment), cut_pending_usd: sum(cutPending), unknown_amounts: [...needsInvoice, ...awaitingPayment].filter((x) => !x.amount).length },
  };
}

// 9am Discord digest
export async function moneyDigest() {
  let m = await moneyChase();
  // Same check as the Invoices tab: a deal already invoiced isn't "not raised", and a video posted today waits a day
  try { const { invoicePlan } = await import('./hq.js'); m = invoicePlan(m, [], await openDeals().catch(() => []), m.today); m.needs_invoice = m.needs_invoice.filter((x) => x.remind_ok !== false); } catch { /* digest still goes out */ }
  const L = [`💰 **Money to chase · ${m.today}**`];
  const line = (x) => `• ${x.brand} × ${x.creator}${x.amount ? ' · ' + usd(x.amount) : ''} · ${x.days}d`;
  const block = (title, xs, fmt = line, max = 10) => {
    if (!xs.length) return;
    L.push(`\n${title}`);
    for (const x of xs.slice(0, max)) L.push(fmt(x));
    if (xs.length > max) L.push(`• …and ${xs.length - max} more (HQ tab has the full list)`);
  };
  block(`🧾 **Posted, invoice not sent yet (${m.needs_invoice.length})** — ask the creator for their invoice`, m.needs_invoice, (x) => `• ${x.brand} × ${x.creator}${x.amount ? ' · ' + usd(x.amount) : ''} · posted ${x.days}d ago`);
  block(`⏳ **Waiting for payment (${m.awaiting_payment.length}) · ${usd(m.totals.awaiting_usd) || '$0'}**`, m.awaiting_payment, (x) => `• ${x.brand} × ${x.creator}${x.amount ? ' · ' + usd(x.amount) : ''} · ${x.invoiced ? `invoiced ${x.days}d ago` : `unpaid ${x.days}d, invoice date unknown`}`);
  block(`🤐 **Brand gone quiet ${QUIET_DAYS}+ days (${m.quiet.length})**`, m.quiet, (x) => `• ${x.brand} × ${x.creator} · ${x.stage} · no reply ${x.days}d${x.follow_ups ? ` (${x.follow_ups} follow-ups sent)` : ''}`);
  block(`✉️ **Brand replied, we haven't (${m.reply_needed.length})**`, m.reply_needed, (x) => `• ${x.brand} × ${x.creator} · ${x.stage} · ${x.days}d`);
  block(`🏦 **NOOCAP cut to collect (${m.cut_pending.length}) · ${usd(m.totals.cut_pending_usd) || '$0'}**`, m.cut_pending, (x) => `• ${x.creator} · ${x.brand}${x.amount ? ' · ' + usd(x.amount) + ` (${x.cut_percent}%)` : ''}`, 6);
  if (L.length === 1) L.push('Nothing to chase today ✅');
  if (m.totals.unknown_amounts) L.push(`\n_${m.totals.unknown_amounts} rows have no amount yet, fill Amount USD in Sponsor Video Revenue._`);
  // Discord caps a message at 2000 characters, so long digests go out in parts
  let buf = '';
  for (const l of L) {
    if ((buf + '\n' + l).length > 1900) { await discord(buf, 'pm'); buf = ''; }
    buf = buf ? buf + '\n' + l : l;
  }
  if (buf) await discord(buf, 'pm');
  return m;
}
