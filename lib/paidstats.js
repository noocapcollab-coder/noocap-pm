// "Which brand paid yesterday?" (Harsh, Dec 23: the chat said "No brands paid yesterday" while HoneyBook x Chris's
// $2,000 landed overnight). Payments come from both places the PM marks them: a deal's Paid Date and the sponsor
// revenue rows' Payment Received (part payments), merged per brand, creator and day. An empty day always shows the
// most recent payments too, because brands are mostly in the US and their "yesterday" is often our "today".
import { notion } from './notion.js';
import { DS } from './tools.js';

const day = (d) => (d ? String(d).slice(0, 10) : '');
const txt = (p) => {
  if (!p) return '';
  if (p.type === 'title' || p.type === 'rich_text') return (p[p.type] || []).map((t) => t.plain_text || '').join('');
  if (p.type === 'select') return p.select?.name || '';
  if (p.type === 'number') return p.number;
  if (p.type === 'date') return p.date?.start || '';
  if (p.type === 'formula') return p.formula?.string ?? p.formula?.number ?? '';
  return '';
};
const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

async function queryDate(ds, prop, from, to) {
  const out = [];
  let cursor;
  do {
    const r = await notion('POST', `/data_sources/${ds}/query`, { page_size: 100, start_cursor: cursor, filter: { and: [{ property: prop, date: { on_or_after: from } }, { property: prop, date: { on_or_before: to } }] } });
    out.push(...(r.results || []));
    cursor = r.has_more ? r.next_cursor : undefined;
  } while (cursor);
  return out;
}

// Pure. One line per brand, creator and day; revenue rows (the real money, part payments included) win over the
// deal's own amount when both exist.
export function mergePayments(deals = [], rows = []) {
  const key = (x) => `${String(x.brand).toLowerCase()}|${String(x.creator).toLowerCase()}|${x.date}`;
  const m = new Map();
  for (const r of rows) {
    const k = key(r);
    const was = m.get(k);
    m.set(k, { ...r, amount: (was?.fromRows ? was.amount : 0) + (Number(r.amount) || 0), fromRows: true });
  }
  for (const d of deals) if (!m.has(key(d))) m.set(key(d), d);
  return [...m.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : String(a.brand).localeCompare(String(b.brand))));
}

export async function paymentsIn({ from, to, creator } = {}) {
  const today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
  from = day(from) || today; to = day(to) || from;
  const back = new Date(Date.parse(`${from}T00:00:00Z`) - 45 * 864e5).toISOString().slice(0, 10);
  const lo = back < from ? back : from;
  const hi = today > to ? today : to;
  const [dealPages, revPages] = await Promise.all([
    queryDate(DS.deals, 'Paid Date', lo, hi).catch(() => []),
    queryDate(DS.revenue, 'Payment Received', lo, hi).catch(() => []),
  ]);
  const deals = dealPages.map((p) => ({ brand: txt(p.properties?.['Brand Name']) || txt(Object.values(p.properties || {}).find((v) => v.type === 'title')), creator: txt(p.properties?.Creator), amount: Number(txt(p.properties?.['Invoice Amount']) || txt(p.properties?.['Final Rate USD']) || 0), date: day(txt(p.properties?.['Paid Date'])), deal: txt(p.properties?.['Deal ID']) }));
  const rows = revPages.map((p) => ({ brand: txt(p.properties?.Brand), creator: txt(p.properties?.Creator), amount: Number(txt(p.properties?.['Amount USD']) || 0), date: day(txt(p.properties?.['Payment Received'])) })).filter((r) => r.brand);
  const c = String(creator || '').toLowerCase();
  const all = mergePayments(deals, rows).filter((x) => x.date && (!c || String(x.creator).toLowerCase().includes(c)));
  const inRange = all.filter((x) => x.date >= from && x.date <= to);
  const recent = all.filter((x) => !(x.date >= from && x.date <= to)).slice(0, 5);
  const total = inRange.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  return { from, to, creator: creator || null, payments: inRange, total, recent };
}

// Pure. WhatsApp text: what came in on the asked days, and when nothing did, the latest payments with their days.
export function formatPaid(s, label) {
  const line = (x, withDay) => `• *${x.brand}* × ${x.creator || '?'}: ${x.amount ? money(x.amount) : 'amount not set'}${withDay ? ` (${x.date})` : ''}`;
  const many = s.from !== s.to;
  if (s.payments.length) {
    return [`💰 *Paid ${label}*: ${money(s.total)} from ${s.payments.length} payment${s.payments.length === 1 ? '' : 's'}`, ...s.payments.map((x) => line(x, many))].join('\n');
  }
  const out = [`💰 Nothing was marked paid ${label}.`];
  if (s.recent.length) out.push('', '*Latest payments:*', ...s.recent.map((x) => line(x, true)));
  return out.join('\n');
}

// "which brand paid yesterday", "did anyone pay today", "payments this week", "what came in on 21st". Pure.
export function paidQuestion(text) {
  const t = String(text || '').toLowerCase();
  if (/https?:\/\//.test(t)) return false;
  if (/\b(unpaid|not paid|owe|owes|owed|outstanding|pending|to collect|due)\b/.test(t)) return false;
  const paidWord = /\b(paid|pay|pays|payed|payment|payments|paymnet|recieved|received|came in|landed)\b/.test(t);
  const ask = /\?|\b(which|who|what|any|anyone|anybody|did|how much|how many|list|show)\b/.test(t);
  const when = /\b(today|yesterday|this week|this month|last week|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}(st|nd|rd|th)?|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/.test(t);
  return paidWord && ask && when;
}
