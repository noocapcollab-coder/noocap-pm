// The PM's tools. Every number the bot quotes is computed here, never by the model.
import { notion, queryAll, flatten, plain, titleOf } from './notion.js';
import { cutRule, cutPctFor, cutApplies } from './cut.js';

export const DS = {
  deals: '70d26268-6d57-4d45-abf7-a599c6f8e0f4',
  revenue: '9f799a64-92cb-4d7b-83b7-100f5bc77464',
  cuts: 'd63fb0df-db77-4cd9-9c94-0d74a36cfebf',
  history: '713e41de-cf62-45b1-8652-bc2f2ad6ea7f',
  agentLog: '4215bfda-0191-4e77-a40b-4c2d8b6e0d70',
  memory: '9e77872b-4b7d-4524-926d-e684a6e797fe',
  intake: '13cf6abc-bcfc-4a35-95d5-e130fd58e720', // Video Intake: handoffs before 26 Oct 2026 (read-only history, older in-flight videos)
  tracker: '8fceee86-cd0d-4045-9b4f-33363fcd25c1', // EDIT TRACKER: every video from assignment to posted, since 26 Oct 2026
  leads: 'a63d1576-b2b7-41c0-822e-57d54b224f6d',
};

export const BOARDS = [
  { creator: 'Brad', ds: '28b508e9-9dda-81ba-8d7f-000b84b83fbd' },
  { creator: 'Chris', ds: '2a1508e9-9dda-8125-bd63-000bb75578dd' },
  { creator: 'Lindsay', ds: '301508e9-9dda-811b-83c7-000b46be09b1' },
  { creator: 'Emtech', ds: '328508e9-9dda-8000-b3c9-000b0d791507' },
  { creator: 'Duncan', ds: '328508e9-9dda-8186-b4ca-000bd212e84b' },
  { creator: 'Valeri', ds: 'f0dbec00-505d-4e16-8e51-b2fcfea21445' },
  { creator: 'David Iya', ds: '898508e9-9dda-8383-ad90-070f01618f5a' },
  { creator: 'Nicole', ds: '25b449d2-35ba-4026-992e-39af9974b158' },
  { creator: 'Dmytro', ds: '36b508e9-9dda-8004-a37f-000b460c8c46' },
  { creator: 'AI Learns', ds: 'af9dcf07-9aef-4ee1-b627-bbc904dfe227' },
  { creator: 'Suleiman', ds: '425508e9-9dda-8152-bacd-000bcd694d0d' }, // SULEIMAN NAJIM - CONTENT, Nov 30
];

const EDITORS = ['Abhishek', 'Prateek', 'Sumith', 'Prabal', 'Parvez'];
const CLOSED_DEAL = ['Paid', 'Lost'];
// Follow-ups: the 1st goes 3 days after our last email, the 2nd 5 days after that, the 3rd 9 days after that.
// FOLLOW_UP_GAPS="3,5,9" in Vercel changes it.
export const FOLLOW_GAPS = String(process.env.FOLLOW_UP_GAPS || '3,5,9').split(',').map(Number).filter((n) => n > 0);
export const followGap = (n) => FOLLOW_GAPS[Math.min(n, FOLLOW_GAPS.length - 1)];
// No follow-ups on Saturday or Sunday, in India or in the US (most brands): nothing goes out from Saturday
// morning IST until Monday morning IST, when it's already Monday in New York too.
// Brands are mostly in the US, so the weekend is US time (Harsh, Nov 7): Friday evening IST is still Friday in New York.
export function isWeekend(d = new Date()) {
  const day = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'America/New_York' }).format(d);
  return ['Sat', 'Sun'].includes(day);
}
export const LATE_WINDOW = 7; // days a past post date still counts as late

// ---------- small helpers ----------
export const todayIST = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
// An exact moment written with India's offset ("2026-10-13T04:41:00.000+05:30"): its first 10 characters are the India
// date, so every date-only reader keeps working, and two stamps still sort correctly within the same day.
export const istStamp = (ms = Date.now()) => new Date(Number(ms) + 5.5 * 36e5).toISOString().slice(0, 19) + '+05:30';
// A new sponsor video posts 6 days after the brief or contract arrives (brief on the 14th, posting on the 20th),
// unless the brand gave its own go-live date. SPONSOR_POST_DAYS in Vercel changes the gap.
export const sponsorPostDate = (fromDay = todayIST()) => new Date(Date.parse(fromDay + 'T00:00:00Z') + Number(process.env.SPONSOR_POST_DAYS || 6) * 864e5).toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() + 5.5 * 36e5 - n * 864e5).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const money = (n) => Math.round((n || 0) * 100) / 100;
const lc = (s) => String(s || '').toLowerCase().trim();
const matches = (value, wanted) => !wanted || lc(value).includes(lc(wanted));
// Brand names are written many ways ("PineAI", "Pine AI", "pine.ai"): compare on letters only, without AI/app/inc endings
const brandKey = (s) => lc(s).replace(/[^a-z0-9]+/g, '').replace(/(ai|app|hq|io|inc|llc|ltd|labs?)$/, '') || lc(s).replace(/[^a-z0-9]+/g, '');
const sameBrand = (name, wanted) => { const a = brandKey(name), b = brandKey(wanted); return !!a && !!b && b.length >= 3 && (a.includes(b) || (a.length >= 3 && b.includes(a))); };
const creatorKey = (s) => {
  const k = lc(s);
  if (k.startsWith('valer')) return 'valeri';
  if (k.startsWith('david')) return 'david iya';
  if (k.startsWith('dym') || k.startsWith('dmy')) return 'dymtro';
  return k;
};
const sameCreator = (a, b) => !b || creatorKey(a) === creatorKey(b);
const inRange = (d, from, to) => (!from || (d && d.slice(0, 10) >= from)) && (!to || (d && d.slice(0, 10) <= to));

function stageOf(status) {
  const s = lc(status);
  const intake = { assigned: 'Editing', editing: 'Editing', 'claude running': 'Editing', 'manual editing': 'Editing', 'editor review': 'Editing', 'in review': 'Review', 'send to brand': 'Review', 'with brand': 'Review', changes: 'Review', 'to post': 'Ready', posted: 'Posted' };
  if (intake[s]) return intake[s];
  const num = parseInt(s, 10);
  if (s.includes('archive') || num === 13) return 'Archived';
  if (s.includes('scheduled')) return 'Ready';
  if (s.includes('idea bank')) return 'Scripting';
  if (!Number.isNaN(num)) {
    if (num <= 5) return 'Scripting';
    if (num === 6) return 'Filming';
    if (num === 7) return 'Editing';
    if (num === 8 || num === 9) return 'Review';
    if (num === 10 || num === 11) return 'Ready';
    if (num === 12) return 'Posted';
  }
  return 'Other';
}

function readVideo(page, creator) {
  const props = page.properties || {};
  let status = '', editorRaw = '', postDate = null, sponsor = false, trial = false, rate = null, format = null, typed = false, brandCard = false;
  for (const [name, p] of Object.entries(props)) {
    const n = lc(name);
    if (n === 'status' && (p.type === 'select' || p.type === 'status')) status = plain(p) || '';
    if (n.includes('editor') && !n.includes('thread') && !editorRaw) editorRaw = String(plain(p) || '');
    if (p.type === 'date' && n.includes('post') && (!postDate || n.includes('date'))) postDate = p.date?.start || postDate;
    if ((n === 'type' || n.includes('sponsor')) && /sponsor/i.test(String(plain(p) || ''))) sponsor = true;
    if (p.type === 'checkbox' && n.includes('sponsor') && p.checkbox) sponsor = true;
    if (n === 'type' && String(plain(p) || '').trim()) typed = true;
    if (n === 'brand email' && String(plain(p) || '').trim()) brandCard = true;
    // Trial reels (TYPE includes TRIALS, Harsh Nov 25): shown as TRIAL on the dashboard so editors know what they're making
    if (n === 'type' && /trial/i.test(String(plain(p) || ''))) trial = true;
    if ((n === 'format' || n === 'content type') && plain(p)) format = /long/i.test(String(plain(p))) ? 'Long form' : 'Short form';
    if (p.type === 'number' && /\b(rate|amount|price|fee)\b/.test(n) && !/com|cut|%/.test(n) && p.number) rate = p.number;
  }
  // A card with no Type but a Brand Email is a brand deal card: count it as sponsor (Harsh, Nov 28:
  // Higgsfield x Lindsay, posted Nov 24, was missing from the revenue dashboard because its Type was empty)
  if (!sponsor && !typed && brandCard) sponsor = true;
  const editor = EDITORS.find((e) => lc(editorRaw).includes(lc(e))) || (editorRaw ? editorRaw : null);
  return { creator, title: titleOf(page), status, stage: stageOf(status), editor, post_date: postDate, sponsor, trial: trial && !sponsor, format, url: page.url, id: page.id, rate, edited: page.last_edited_time };
}

// ---------- tool implementations ----------
async function moneySummary({ creator, from, to, include_items = false }) {
  const [revPages, cutPages] = await Promise.all([queryAll(DS.revenue), queryAll(DS.cuts)]);
  const cutPct = {};
  for (const p of cutPages) {
    const r = flatten(p);
    if (r.Creator != null) cutPct[creatorKey(r.Creator)] = r['Cut Percent'] == null ? null : cutRule(r);
  }
  const by = {};
  const unpaid = [];
  const items = [];
  for (const p of revPages) {
    const r = flatten(p);
    if (!sameCreator(r.Creator, creator)) continue;
    const when = r['Payment Received'] || r['Posted Date'] || r._created;
    if (!inRange(when, from, to)) continue;
    const key = r.Creator || '(no creator)';
    const rule = cutPct[creatorKey(key)];
    const pct = rule ? rule.pct : rule;
    const when2 = { dates: [r['Posted Date'], r['Invoice Sent'], r['Payment Received'], r._created] };
    if (rule?.from && !cutApplies(rule.from, when2)) continue; // older than NOOCAP's start date with this creator
    const amount = Number(r['Amount USD'] || 0);
    const cut = (amount * cutPctFor(rule, when2)) / 100;
    const b = (by[key] ||= { creator: key, videos: 0, gross_usd: 0, paid_usd: 0, unpaid_usd: 0, cut_percent: pct ?? 'MISSING', ...(rule?.from ? { cut_starts_from: rule.from } : {}), noocap_cut_usd: 0, cut_collected_usd: 0, cut_not_collected_usd: 0 });
    b.videos++;
    b.gross_usd += amount;
    if (r.Paid === true) b.paid_usd += amount; else b.unpaid_usd += amount;
    b.noocap_cut_usd += cut;
    if (r['Cut Collected'] === true) b.cut_collected_usd += cut; else b.cut_not_collected_usd += cut;
    if (r.Paid !== true) unpaid.push({ creator: key, brand: r.Brand || null, video: r['Video Title'] || null, amount_usd: amount });
    if (include_items) items.push({ creator: key, brand: r.Brand || null, video: r['Video Title'] || null, amount_usd: amount, paid: r.Paid === true, payment_received: r['Payment Received'] || null, cut_usd: money(cut), cut_collected: r['Cut Collected'] === true });
  }
  const creators = Object.values(by).map((b) => {
    for (const k of Object.keys(b)) if (k.endsWith('_usd')) b[k] = money(b[k]);
    return b;
  }).sort((a, b) => b.gross_usd - a.gross_usd);
  const totals = { videos: 0, gross_usd: 0, paid_usd: 0, unpaid_usd: 0, noocap_cut_usd: 0, cut_collected_usd: 0, cut_not_collected_usd: 0 };
  for (const c of creators) for (const k of Object.keys(totals)) totals[k] += c[k];
  for (const k of Object.keys(totals)) if (k.endsWith('_usd')) totals[k] = money(totals[k]);
  return {
    source: 'Sponsor Video Revenue joined with Creator Cut. NOOCAP cut = Amount USD x Cut Percent, only on videos from cut_starts_from onward when a creator has one.',
    period: { from: from || 'all time', to: to || 'today', date_used: 'Payment Received, else row created date' },
    totals, creators, unpaid_videos: unpaid.slice(0, 40),
    ...(include_items ? { items: items.slice(0, 80) } : {}),
  };
}

async function deals({ creator, stage, brand, open_only = true }) {
  const pages = await queryAll(DS.deals);
  const today = todayIST();
  const rows = [];
  const byStage = {};
  for (const p of pages) {
    const r = flatten(p);
    if (!sameCreator(r.Creator, creator)) continue;
    if (!matches(r['Deal Stage'], stage)) continue;
    if (brand && !sameBrand(r['Brand Name'], brand)) continue;
    const st = r['Deal Stage'] || '(no stage)';
    if (open_only && CLOSED_DEAL.includes(st) && !stage) continue;
    const s = (byStage[st] ||= { deals: 0, value_usd: 0 });
    s.deals++;
    s.value_usd = money(s.value_usd + Number(r['Final Rate USD'] || 0));
    const due = r['Invoice Due Date'];
    const invoiceOverdue = due && st !== 'Paid' && due < today ? daysBetween(due, today) : null;
    const ourDay = r['Last Our Reply'] ? istStamp(Date.parse(r['Last Our Reply'])).slice(0, 10) : null;
    const brandSilent = r['Last Our Reply'] && (!r['Last Brand Reply'] || Date.parse(r['Last Brand Reply']) < Date.parse(r['Last Our Reply'])) ? daysBetween(ourDay, today) : null;
    rows.push({
      brand: r['Brand Name'] || 'Untitled', creator: r.Creator || null, stage: st,
      final_rate_usd: r['Final Rate USD'] ?? null, offer: r['Offer Amount'] != null ? `${r['Offer Amount']} ${r['Offer Currency'] || ''}`.trim() : null,
      deliverables: r.Deliverables || null, deadline: r.Deadline || null, deadline_type: r['Deadline Type'] || null,
      next_action: r['Next Action'] || null, next_action_date: r['Next Action Date'] || null,
      follow_ups_sent: r['Follow-ups Sent'] ?? 0, paused: r.Paused === true, needs_check: r['Needs Check'] === true,
      last_brand_reply: r['Last Brand Reply'] || null, last_our_reply: r['Last Our Reply'] || null,
      days_waiting_on_brand: brandSilent,
      script_sent: r['Script Sent Date'] || null, script_approved: r['Script Approved Date'] || null,
      posted_links: r['Posted Links'] || null, links_sent: r['Links Sent Date'] || null,
      invoice_amount: r['Invoice Amount'] ?? null, invoice_sent: r['Invoice Sent Date'] || null, invoice_due: due || null,
      invoice_overdue_days: invoiceOverdue, paid_date: r['Paid Date'] || null,
      notes: (r['Agent Notes'] || r.Notes || '').slice(0, 300) || null, url: r._url,
    });
  }
  rows.sort((a, b) => (a.next_action_date || '9999').localeCompare(b.next_action_date || '9999'));
  return {
    today, count: rows.length, by_stage: byStage,
    overdue_invoices: rows.filter((d) => d.invoice_overdue_days > 0).map((d) => ({ brand: d.brand, creator: d.creator, amount: d.invoice_amount, days_overdue: d.invoice_overdue_days })),
    actions_due: rows.filter((d) => d.next_action_date && d.next_action_date.slice(0, 10) <= today && !d.paused).map((d) => ({ brand: d.brand, creator: d.creator, next_action: d.next_action, date: d.next_action_date })),
    deals: rows.slice(0, 40),
    note: rows.length > 40 ? `Showing 40 of ${rows.length}. Narrow by creator or stage for the rest.` : undefined,
  };
}

async function pipeline({ creator, stage, editor, only_overdue = false, include_posted = false, post_date_from, post_date_to }) {
  const boards = BOARDS.filter((b) => sameCreator(b.creator, creator));
  const today = todayIST();
  const results = await Promise.all(boards.map(async (b) => {
    try { return { b, pages: await queryAll(b.ds) }; } catch (e) { return { b, error: e.message }; }
  }));
  const counts = {};
  const videos = [];
  const errors = [];
  for (const { b, pages, error } of results) {
    if (error) { errors.push(`${b.creator}: ${error.slice(0, 120)}`); continue; }
    const c = (counts[b.creator] ||= {});
    for (const page of pages) {
      const v = readVideo(page, b.creator);
      if (!v.status || v.stage === 'Archived') continue;
      c[v.stage] = (c[v.stage] || 0) + 1;
      // Date questions ("what's posting today / this week") look at every card with that post date, posted or not
      const pd = v.post_date ? v.post_date.slice(0, 10) : null;
      const byDate = post_date_from || post_date_to;
      if (byDate && (!pd || (post_date_from && pd < post_date_from) || (post_date_to && pd > post_date_to))) continue;
      if (v.stage === 'Posted' && !include_posted && !byDate && lc(stage) !== 'posted') continue;
      if (stage && lc(v.stage) !== lc(stage) && !matches(v.status, stage)) continue;
      if (editor && !matches(v.editor, editor)) continue;
      // Only the last 7 days count as late; older past-dated cards were posted but never moved on the board, so they're ignored
      const late = v.post_date && v.post_date.slice(0, 10) < today && v.post_date.slice(0, 10) >= daysAgo(LATE_WINDOW) && v.stage !== 'Posted';
      v.days_past_post_date = late ? daysBetween(v.post_date.slice(0, 10), today) : null;
      v.flag = late ? (v.stage === 'Ready' ? 'ready but post date passed (missed posting)' : 'post date passed before the edit finished') : null;
      if (only_overdue && !late) continue;
      delete v.edited;
      videos.push(v);
    }
  }
  const order = { Review: 0, Editing: 1, Ready: 2, Filming: 3, Scripting: 4, Posted: 5, Other: 6 };
  videos.sort((a, b) => (b.days_past_post_date || 0) - (a.days_past_post_date || 0) || (order[a.stage] ?? 9) - (order[b.stage] ?? 9));
  return {
    today, stage_counts_by_creator: counts, matching_videos: videos.length,
    videos: videos.slice(0, 80),
    note: videos.length > 60 ? `Showing 60 of ${videos.length}.` : undefined,
    errors: errors.length ? errors : undefined,
  };
}

// Every live video on every creator board (archived left out). Used by the HQ dashboard.
// The shared board snapshot (api/boards.js), served from Vercel's edge: the last ~150 days of every board in one
// fast request instead of paging each board's whole history out of Notion
export async function boardsSnapshot() {
  const k = process.env.BOARDS_KEY;
  if (!k) return null;
  try {
    const r = await fetch(`https://noocap-pm.vercel.app/api/boards?k=${encodeURIComponent(k)}`, { signal: AbortSignal.timeout(20000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
// Reads recent cards from the shared snapshot (one edge request) instead of paging every board's full history out
// of Notion each time; falls back to Notion when the snapshot isn't there. quick:false forces the full read.
export async function allVideos({ quick = true } = {}) {
  const snap = quick ? await boardsSnapshot() : null;
  const results = await Promise.all(BOARDS.map(async (b) => {
    const hit = snap?.boards?.[b.ds.replace(/-/g, '')];
    if (hit && !hit.error) return { b, pages: hit.rows };
    try { return { b, pages: await queryAll(b.ds) }; } catch (e) { return { b, error: e.message }; }
  }));
  const videos = [];
  const errors = [];
  for (const { b, pages, error } of results) {
    if (error) { errors.push(`${b.creator}: ${error.slice(0, 120)}`); continue; }
    for (const page of pages) {
      const v = readVideo(page, b.creator);
      if (!v.status || v.stage === 'Archived') continue;
      videos.push(v);
    }
  }
  return { videos, errors };
}
export { readVideo, stageOf, editorOutput, deals as dealsSummary, moneySummary, agentLog };

async function teamActivity({ days = 7, from, to, person, creator }) {
  const start = from || daysAgo(days);
  const end = to || todayIST();
  const pages = await queryAll(DS.history, { property: 'Changed At', date: { on_or_after: start } });
  const people = {};
  const moves = [];
  const bump = (name, key, n = 1) => { const p = (people[name] ||= { submitted_for_review: 0, changes_received: 0, reached_ready: 0, posted: 0, edit_hours: [] }); p[key] = Array.isArray(p[key]) ? p[key] : p[key] + n; return p; };
  for (const page of pages) {
    const r = flatten(page);
    const when = (r['Changed At'] || '').slice(0, 10);
    if (!inRange(when, start, end)) continue;
    if (!sameCreator(r.Creator, creator)) continue;
    const who = r.Editor || null;
    if (person && !matches(who, person)) continue;
    const toS = r['To Status'] || '';
    const fromS = r['From Status'] || '';
    if (fromS === '(first seen)') continue; // a starting row, not a real move
    const toStage = r['To Stage'] || stageOf(toS);
    if (who) {
      const intakeSubmit = r.Source === 'Video Intake' && fromS === '(intake form)';
      if (intakeSubmit || (toStage === 'Review' && !/change/i.test(toS) && stageOf(fromS) === 'Editing')) {
        const p = bump(who, 'submitted_for_review');
        if (r['Hours In Previous'] != null && stageOf(fromS) === 'Editing') p.edit_hours.push(r['Hours In Previous']);
      }
      if (/change/i.test(toS)) bump(who, 'changes_received');
      if (toStage === 'Ready') bump(who, 'reached_ready');
      if (toStage === 'Posted') bump(who, 'posted');
    }
    moves.push({ when: r['Changed At'], video: r.Video || 'Untitled', creator: r.Creator || null, from: fromS, to: toS, editor: who, source: r.Source || null, hours_in_previous: r['Hours In Previous'] ?? null });
  }
  const summary = Object.entries(people).map(([name, p]) => {
    const hrs = p.edit_hours;
    const out = { person: name, ...p, avg_hours_in_edit: hrs.length ? Math.round((hrs.reduce((a, b) => a + b, 0) / hrs.length) * 10) / 10 : null };
    delete out.edit_hours;
    return out;
  });
  moves.sort((a, b) => String(b.when).localeCompare(String(a.when)));
  return {
    period: { from: start, to: end },
    tracking_started: '2026-09-25 (STATUS HISTORY has no data before this, so earlier periods look empty)',
    people: summary, total_moves: moves.length, recent_moves: moves.slice(0, 40),
  };
}

async function agentLog({ days = 7, area, outcome }) {
  const start = daysAgo(days);
  // Newest first, so the feed always has the latest events even when the week has more rows than we read
  const pages = [];
  let cursor, capped = false;
  do {
    const body = { page_size: 100, filter: { property: 'Time', date: { on_or_after: start } }, sorts: [{ property: 'Time', direction: 'descending' }] };
    if (cursor) body.start_cursor = cursor;
    const res = await notion('POST', `/data_sources/${DS.agentLog}/query`, body);
    pages.push(...(res.results || []).filter((p) => !p.in_trash));
    cursor = res.has_more ? res.next_cursor : undefined;
    if (cursor && pages.length >= 1500) { capped = true; break; }
  } while (cursor);
  // AI cost comes from the (much smaller) set of rows that cost anything, so it's complete even when events are capped
  const costRows = capped ? await queryAll(DS.agentLog, { and: [{ property: 'Time', date: { on_or_after: start } }, { property: 'Cost USD', number: { greater_than: 0 } }] }, { maxPages: 5000 }).catch(() => []) : null;
  const byOutcome = {};
  let cost = 0, tokIn = 0, tokOut = 0;
  const rows = [];
  for (const page of pages) {
    const r = flatten(page);
    if (!matches(r.Area, area) || !matches(r.Outcome, outcome)) continue;
    byOutcome[r.Outcome || '(none)'] = (byOutcome[r.Outcome || '(none)'] || 0) + 1;
    cost += Number(r['Cost USD'] || 0); tokIn += Number(r['Tokens In'] || 0); tokOut += Number(r['Tokens Out'] || 0);
    rows.push({ time: r.Time, event: r.Event, area: r.Area || null, outcome: r.Outcome || null, creator: r.Creator || null, person: r.Person || null, details: (r.Details || '').slice(0, 200) || null });
  }
  rows.sort((a, b) => String(b.time).localeCompare(String(a.time)));
  if (costRows) cost = costRows.reduce((n, p) => n + Number(flatten(p)['Cost USD'] || 0), 0);
  return { period_from: start, events: rows.length, events_capped: capped, by_outcome: byOutcome, ai_cost_usd: money(cost), tokens_in: tokIn, tokens_out: tokOut, recent: rows.slice(0, 30) };
}

async function searchNotion({ query }) {
  const res = await notion('POST', '/search', { query, page_size: 10 });
  return {
    results: (res.results || []).map((r) => ({
      id: r.id, type: r.object, title: r.object === 'page' ? titleOf(r) : (r.title || []).map((t) => t.plain_text).join('') || r.name || 'Untitled',
      url: r.url, last_edited: r.last_edited_time,
    })),
  };
}

async function readPage({ page_id }) {
  const id = String(page_id).replace(/^.*?([0-9a-f]{32}|[0-9a-f-]{36}).*$/i, '$1');
  const page = await notion('GET', `/pages/${id}`);
  const blocks = await notion('GET', `/blocks/${id}/children?page_size=100`);
  const lines = [];
  for (const b of blocks.results || []) {
    const rt = b[b.type]?.rich_text;
    if (!rt) continue;
    const text = rt.map((t) => t.plain_text).join('');
    if (!text.trim()) continue;
    const prefix = b.type.startsWith('heading') ? '## ' : b.type.includes('list') ? '- ' : b.type === 'to_do' ? (b.to_do.checked ? '[x] ' : '[ ] ') : '';
    lines.push(prefix + text);
  }
  const content = lines.join('\n');
  return { properties: flatten(page), content: content.slice(0, 6000), truncated: content.length > 6000 || !!blocks.has_more };
}



// Delivered videos: EDIT TRACKER (Send for review on the brief page, since 26 Oct 2026) plus Video Intake (the old
// Editor Handoff Form, full history before that)
const istDate = (iso) => (iso ? (iso.length <= 10 ? iso : new Date(new Date(iso).getTime() + 5.5 * 36e5).toISOString().slice(0, 10)) : null);
const avg = (arr) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null);
const niceName = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s);
const INTAKE_CREATOR = { valerie: 'Valeri', david: 'David Iya', nicole: 'Nicole', emtech: 'Emtech' };

async function editorOutput({ from, to, days = 7, editor, creator, include_videos = true, video_limit = 60 }) {
  const start = from || daysAgo(days);
  const end = to || todayIST();
  const since = [
    { property: 'Posted At', date: { on_or_after: start } },
    { property: 'Changes Requested At', date: { on_or_after: start } },
    { property: 'Approved At', date: { on_or_after: start } },
  ];
  const [trackerPages, intakePages] = await Promise.all([
    queryAll(DS.tracker, { or: [{ property: 'Draft Submitted At', date: { on_or_after: start } }, ...since] }).catch(() => []),
    queryAll(DS.intake, { or: [{ timestamp: 'created_time', created_time: { on_or_after: new Date(new Date(start + 'T00:00:00+05:30')).toISOString() } }, ...since] }),
  ]);
  // In EDIT TRACKER a row exists from assignment, so "delivered" is the first Send for review, not the row's creation
  const pages = [...trackerPages.map((p) => ({ ...p, _delivered: (p.properties?.['Draft Submitted At']?.date?.start) || null })), ...intakePages.map((p) => ({ ...p, _delivered: p.created_time }))];
  const people = {};
  const byCreator = {};
  const videos = [];
  const statusNow = {};
  for (const page of pages) {
    const r = flatten(page);
    const ed = niceName(r.Editor) || '(no editor)';
    const cr = INTAKE_CREATOR[lc(r.Creator)] || r.Creator || '(no creator)';
    if (editor && !matches(ed, editor)) continue;
    if (creator && !sameCreator(cr, creator)) continue;
    const submitted = istDate(page._delivered);
    const posted = istDate(r['Posted At']);
    const changesAt = istDate(r['Changes Requested At']);
    const approvedAt = istDate(r['Approved At']);
    const inSub = inRange(submitted, start, end);
    const p = (people[ed] ||= { editor: ed, delivered: 0, short_form: 0, long_form: 0, sponsor: 0, revision_rounds: 0, changes_requested_in_period: 0, posted_in_period: 0, approved_in_period: 0, _edit: [], _rev: [], _cycle: [], draft_sla: {} });
    if (inSub) {
      p.delivered++;
      if (/long/i.test(r['CONTENT TYPE'] || r.Format || '')) p.long_form++; else p.short_form++;
      if (/sponsor/i.test(r.TYPE || '')) p.sponsor++;
      p.revision_rounds += Number(r.Revisions || 0);
      if (typeof r['Edit Time (hrs)'] === 'number') p._edit.push(r['Edit Time (hrs)']);
      if (typeof r['Revision Time (hrs)'] === 'number') p._rev.push(r['Revision Time (hrs)']);
      if (typeof r['Total Cycle (hrs)'] === 'number') p._cycle.push(r['Total Cycle (hrs)']);
      if (r['Draft SLA'] != null && r['Draft SLA'] !== '') { const k = String(r['Draft SLA']); p.draft_sla[k] = (p.draft_sla[k] || 0) + 1; }
      byCreator[cr] = (byCreator[cr] || 0) + 1;
      statusNow[r.Status || 'In Review'] = (statusNow[r.Status || 'In Review'] || 0) + 1;
      videos.push({ title: r['Video Title'] || 'Untitled', editor: ed, creator: cr, submitted, status: r.Status || 'In Review', type: r.TYPE || null, format: r['CONTENT TYPE'] || r.Format || null, revisions: r.Revisions ?? 0, posted: posted || null, approved: approvedAt || null, post_due: istDate(r['Post Due']), sla: r['Draft SLA'] ?? null, url: page.url });
    }
    if (inRange(changesAt, start, end)) p.changes_requested_in_period++;
    if (inRange(posted, start, end)) p.posted_in_period++;
    if (inRange(approvedAt, start, end)) p.approved_in_period++;
    // Finished = the brand or team signed it off (To Post) or it went live, counted once per video
    if (inRange(approvedAt, start, end) || inRange(posted, start, end)) p.finished_in_period = (p.finished_in_period || 0) + 1;
  }
  const editors = Object.values(people).map((p) => {
    const out = { ...p, avg_edit_hours: avg(p._edit), avg_revision_hours: avg(p._rev), avg_cycle_hours: avg(p._cycle) };
    delete out._edit; delete out._rev; delete out._cycle;
    return out;
  }).filter((p) => p.delivered || p.posted_in_period || p.changes_requested_in_period || p.approved_in_period || p.finished_in_period)
    .sort((a, b) => b.delivered - a.delivered);
  const totals = { delivered: 0, posted_in_period: 0, changes_requested_in_period: 0, revision_rounds: 0, approved_in_period: 0, finished_in_period: 0 };
  for (const e of editors) for (const k of Object.keys(totals)) totals[k] += e[k] || 0;
  videos.sort((a, b) => String(b.submitted).localeCompare(String(a.submitted)));
  return {
    source: 'EDIT TRACKER (Send for review on the brief page) plus Video Intake (the old Editor Handoff Form, before 26 Oct 2026). delivered = videos editors first sent for review in the period (IST).',
    period: { from: start, to: end },
    totals, editors, delivered_by_creator: byCreator, current_status_of_delivered: statusNow,
    ...(include_videos ? { videos: videos.slice(0, video_limit) } : {}),
  };
}

// ---------- memory (PM MEMORY in Notion) ----------
const MEMORY_CATEGORIES = ['Rule', 'Fact', 'Preference', 'Correction', 'Person', 'Money'];
const SOURCE_NAME = { whatsapp: 'WhatsApp', discord: 'Discord', dashboard: 'Dashboard chat' };

// Every remembered note that has not been ticked "Forget", oldest first
export async function loadMemory() {
  const pages = await queryAll(DS.memory, { property: 'Forget', checkbox: { equals: false } }, { useCache: false });
  return pages
    .map((p) => { const r = flatten(p); return { id: r['Memory ID'] || null, category: r.Category || 'Fact', note: r.Note || '', added: r.Added || r._created, pageId: p.id }; })
    .filter((m) => m.note)
    .sort((a, b) => String(a.added).localeCompare(String(b.added)));
}

export function memoryBlock(memories) {
  if (!memories.length) return 'PM MEMORY: nothing saved yet.';
  return 'PM MEMORY (what Harsh and Pratham have taught you, oldest first):\n' +
    memories.map((m) => `- [${m.id}] (${m.category}) ${m.note}`).join('\n');
}

async function remember({ note, category = 'Fact' }, ctx = {}) {
  const text = String(note || '').trim().slice(0, 600);
  if (!text) return { error: 'Empty note' };
  const existing = await loadMemory();
  const dupe = existing.find((m) => lc(m.note) === lc(text));
  if (dupe) return { saved: false, reason: 'Already remembered', id: dupe.id };
  const cat = MEMORY_CATEGORIES.includes(category) ? category : 'Fact';
  const res = await notion('POST', '/pages', {
    parent: { type: 'data_source_id', data_source_id: DS.memory },
    properties: {
      Note: { title: [{ type: 'text', text: { content: text } }] },
      Category: { select: { name: cat } },
      Added: { date: { start: new Date().toISOString() } },
      Source: { select: { name: SOURCE_NAME[ctx.channel] || 'Dashboard chat' } },
    },
  });
  const id = res?.properties?.['Memory ID'] ? plain(res.properties['Memory ID']) : null;
  return { saved: true, id, note: text, category: cat };
}

async function forget({ memory_id, text }) {
  const existing = await loadMemory();
  const want = lc(memory_id).replace(/\s/g, '');
  const hits = existing.filter((m) => (want && lc(m.id) === want) || (!want && text && lc(m.note).includes(lc(text))));
  if (!hits.length) return { forgotten: 0, reason: 'No matching memory. Check the id in the PM MEMORY list.' };
  if (hits.length > 1 && !want) return { forgotten: 0, reason: 'Several memories match; pass memory_id instead', matches: hits.map((m) => ({ id: m.id, note: m.note })) };
  for (const m of hits) await notion('PATCH', `/pages/${m.pageId}`, { properties: { Forget: { checkbox: true } } });
  return { forgotten: hits.length, notes: hits.map((m) => ({ id: m.id, note: m.note })) };
}

// ---------- tool definitions for Claude ----------
export const TOOL_DEFS = [
  {
    name: 'money_summary',
    description: 'Sponsor revenue and NOOCAP\'s cut per creator, computed in code from Sponsor Video Revenue x Creator Cut. Use for anything about money earned, NOOCAP cut or commission, what creators were paid, unpaid sponsor videos, or cut not yet collected. Dates filter on Payment Received (or created date when blank).',
    input_schema: {
      type: 'object',
      properties: {
        creator: { type: 'string', description: 'Optional creator name, e.g. Brad, Duncan, Valeri' },
        from: { type: 'string', description: 'Optional start date YYYY-MM-DD' },
        to: { type: 'string', description: 'Optional end date YYYY-MM-DD' },
        include_items: { type: 'boolean', description: 'Also return each sponsor video row' },
      },
    },
  },
  {
    name: 'money_to_collect',
    description: 'Money still to come in from brands, per creator: invoiced and waiting for payment, posted but invoice not sent yet, and agreed deals not posted yet, with amounts and dates. Use for any question about payments to collect, who owes money, unpaid or outstanding invoices. Pass creator to get only that creator.',
    input_schema: { type: 'object', properties: { creator: { type: 'string' } } },
  },
  {
    name: 'search_brain',
    description: 'The NOOCAP second brain: how we work and why. Searches every brand\'s history (contacts, how they work, what went wrong, open items), creators, the SOP library, editing style and playbooks per client, the n8n automations, PM memory and the lessons from past mistakes. Call it on most questions that name a brand, creator or editor, ask how or why something is done, or ask for advice, together with the live tools: "how do we…", "why does…", "what did we agree / learn with <brand>", "what is <creator>\'s style", "what performs for <creator>", "who handles…", SOPs and rules. It has no money: for live stages, rates and payments use find_brand, deals or money tools.',
    input_schema: { type: 'object', properties: { query: { type: 'string', description: 'Keywords: brand, creator, system or topic' } }, required: ['query'] },
  },
  {
    name: 'find_brand',
    description: 'Everything about one brand in one call: its brand deal (stage, rate, next action), any creator-inbox lead or negotiation, the video cards with that brand in the title, the emails the PM read about it in the last 45 days (with summaries and feedback), and drafts waiting in Approvals. Use this FIRST whenever a question names a brand ("update on Joylo", "feedback on the Pine AI script"). Spelling-tolerant (PineAI = Pine AI).',
    input_schema: { type: 'object', properties: { brand: { type: 'string' }, creator: { type: 'string', description: 'Optional' } }, required: ['brand'] },
  },
  {
    name: 'pm_results',
    description: 'What the PM automation achieved: brand deals it negotiated and closed in creator inboxes (with the price path it took and the agreed amount), offers it is still negotiating, offers lost after it quoted, and how many emails of each kind it sent. Use for any question about results, conversions, what the automation/AI closed, won or lost, or how the PM is performing.',
    input_schema: { type: 'object', properties: { creator: { type: 'string' }, days: { type: 'number', description: 'Look-back window in days (default 60)' } } },
  },
  {
    name: 'query_data',
    description: 'Read any NOOCAP table directly when no other tool fits: deals (Brand Deals Pipeline), revenue (Sponsor Video Revenue), outbox (every email the PM drafted or sent), agent_log (everything the PM did), tracker (EDIT TRACKER), intake (old Video Intake), leads (creator-inbox offers), lessons (PM LESSONS), memory, cuts, or a creator board by creator name (Brad, Chris, Lindsay...). Filter on any field: equals / contains, and dates on or after / on or before. Call with schema_only true first if you are unsure of the field names. Returns up to 100 rows with every field.',
    input_schema: { type: 'object', properties: {
      table: { type: 'string', description: 'deals, revenue, outbox, agent_log, tracker, intake, leads, lessons, memory, cuts, or a creator name for their board' },
      filters: { type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, equals: { type: 'string' }, contains: { type: 'string' }, on_or_after: { type: 'string', description: 'YYYY-MM-DD' }, on_or_before: { type: 'string', description: 'YYYY-MM-DD' }, is_empty: { type: 'boolean' } }, required: ['field'] } },
      sort_field: { type: 'string' }, newest_first: { type: 'boolean' },
      limit: { type: 'number', description: 'Default 50, max 100' },
      schema_only: { type: 'boolean' },
    }, required: ['table'] },
  },
  {
    name: 'payments_received',
    description: 'Brand payments that came in on a day or in a date range (IST), per brand and creator with amounts, from deals\' Paid Date and the revenue rows\' Payment Received. Also returns the latest payments outside the range. Use for "which brand paid yesterday", "did anyone pay today", "payments this week". Never answer "no brands paid" without listing recent.',
    input_schema: { type: 'object', properties: { from: { type: 'string', description: 'First day YYYY-MM-DD (IST)' }, to: { type: 'string', description: 'Last day YYYY-MM-DD (IST)' }, creator: { type: 'string' } }, required: ['from'] },
  },
  {
    name: 'videos_added',
    description: 'Reference reels and carousels added to creators\' boards by sharing Instagram links on WhatsApp (the reel intake): how many were added today, on a day or in a date range, per creator, with titles. Use for "how many videos did we add today", "how many reels for Lindsay this week", "what did Pratham add yesterday".',
    input_schema: { type: 'object', properties: { from: { type: 'string', description: 'First day, YYYY-MM-DD (IST). Default today.' }, to: { type: 'string', description: 'Last day, YYYY-MM-DD (IST). Default today.' }, creator: { type: 'string' } } },
  },
  {
    name: 'leads',
    description: 'Brand offers being negotiated in creator inboxes (mainly Chris): new offers, negotiating, waiting on brand, locked. Use for "any new deals / offers / leads" questions together with deals.',
    input_schema: { type: 'object', properties: { creator: { type: 'string' }, status: { type: 'string', description: 'New offer, Negotiating, Waiting on brand, Needs approval, Locked, Lost' } } },
  },
  {
    name: 'deals',
    description: 'Brand Deals Pipeline: every brand deal with stage, rate, deadlines, follow-ups, script/links/invoice dates. Also returns overdue invoices and deals whose next action is due. Use for brand deals, follow-ups, invoices, what is waiting on a brand, deadlines.',
    input_schema: {
      type: 'object',
      properties: {
        creator: { type: 'string' },
        stage: { type: 'string', description: 'One of Inbound, Negotiating, Price Agreed, Signed, Brief Received, Script Sent, Script Approved, In Production, Submitted, Approved, Posted, Invoiced, Paid, Lost' },
        brand: { type: 'string', description: 'Part of the brand name' },
        open_only: { type: 'boolean', description: 'Default true: hides Paid and Lost unless a stage is given' },
      },
    },
  },
  {
    name: 'pipeline',
    description: 'Live video pipeline across all creator REELS boards: stage counts per creator and matching videos with status, editor, post date, sponsor flag, and a flag when the post date has passed. Stages: Scripting, Filming, Editing, Review, Ready, Posted.',
    input_schema: {
      type: 'object',
      properties: {
        creator: { type: 'string' },
        stage: { type: 'string', description: 'Scripting, Filming, Editing, Review, Ready or Posted (or a raw status like "8- Changes")' },
        editor: { type: 'string', description: 'Abhishek, Prateek, Sumith, Prabal or Parvez' },
        only_overdue: { type: 'boolean', description: 'Only videos whose post date passed in the last 7 days and are not posted (older past-dated cards are treated as already posted)' },
        include_posted: { type: 'boolean' },
        post_date_from: { type: 'string', description: 'YYYY-MM-DD. Only cards whose POST DATE is on or after this. For "posting today" set from and to to today; this returns every card with that date on every board, whatever its stage.' },
        post_date_to: { type: 'string', description: 'YYYY-MM-DD. Only cards whose POST DATE is on or before this.' },
      },
    },
  },
  {
    name: 'editor_output',
    description: 'How many videos the editors delivered, from EDIT TRACKER (every Send for review since 26 Oct 2026) plus Video Intake (the old Editor Handoff Form, full history before that). Per editor: videos delivered in the period, short vs long form, sponsor count, revision rounds, changes requested, posted, average edit / revision / total cycle hours, draft SLA results. Also delivered per creator and a list of the videos. Use this for any question about how many videos were edited, delivered or submitted, or how an editor is performing.',
    input_schema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'YYYY-MM-DD start (inclusive, IST)' },
        to: { type: 'string', description: 'YYYY-MM-DD end (inclusive, IST)' },
        days: { type: 'number', description: 'Look-back in days when from is not given, default 7' },
        editor: { type: 'string' },
        creator: { type: 'string' },
        include_videos: { type: 'boolean', description: 'Default true' },
      },
    },
  },
  {
    name: 'team_activity',
    description: 'Status moves on the creator boards from STATUS HISTORY (only since 2026-09-25). For editor delivery counts use editor_output instead. Covers: per editor videos submitted for review, changes received, reached ready, posted, average hours in edit; for the script writer scripts drafted and sent for approval; plus the recent moves. Use for the script writer script output and recent board moves.',
    input_schema: {
      type: 'object',
      properties: {
        days: { type: 'number', description: 'Look-back window in days, default 7' },
        from: { type: 'string', description: 'Optional YYYY-MM-DD, overrides days' },
        to: { type: 'string', description: 'Optional YYYY-MM-DD' },
        person: { type: 'string', description: 'Editor or scriptwriter name' },
        creator: { type: 'string' },
      },
    },
  },
  {
    name: 'agent_log',
    description: 'What the AI project manager itself has done: AGENT LOG events (emails sent, alerts, skipped, blocked, needs approval, errors) with AI cost and tokens.',
    input_schema: {
      type: 'object',
      properties: {
        days: { type: 'number', description: 'Default 7' },
        area: { type: 'string', description: 'Brand deals, Production, Team, Inboxes, Briefs or System' },
        outcome: { type: 'string' },
      },
    },
  },
  {
    name: 'search_notion',
    description: 'Search the NOOCAP Notion workspace by title. Use to find a specific page (a brief, a script, an SOP) when the other tools do not cover it.',
    input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  {
    name: 'read_page',
    description: 'Read one Notion page: its properties and first ~100 blocks of text. Pass a page id or URL from another tool.',
    input_schema: { type: 'object', properties: { page_id: { type: 'string' } }, required: ['page_id'] },
  },
  {
    name: 'remember',
    description: 'Save one lasting thing to PM MEMORY so you know it in every future chat. Use when the user says remember, corrects you, or states a lasting fact, rule, preference or definition about the agency. Write one clear self-contained sentence with names and numbers, e.g. "Brad\'s invoices are net 30." Do not save one-off questions, current numbers or statuses that live in Notion, or your own guesses.',
    input_schema: {
      type: 'object',
      properties: {
        note: { type: 'string', description: 'One self-contained sentence' },
        category: { type: 'string', enum: ['Rule', 'Fact', 'Preference', 'Correction', 'Person', 'Money'] },
      },
      required: ['note'],
    },
  },
  {
    name: 'forget',
    description: 'Stop using a saved memory (ticks Forget in PM MEMORY). Use when the user says to forget something, or before saving a memory that replaces an older one. Prefer memory_id like MEM-3 from the PM MEMORY list.',
    input_schema: {
      type: 'object',
      properties: {
        memory_id: { type: 'string', description: 'e.g. MEM-3' },
        text: { type: 'string', description: 'Part of the note, if no id' },
      },
    },
  },
];

// Everything we know about one brand, from every place it can live: the deal, the creator-inbox lead,
// the video cards, recent emails the PM read (with their summaries and feedback) and drafts waiting in Approvals
async function findBrand({ brand, creator }) {
  if (!brand || brandKey(brand).length < 3) return { error: 'Give at least 3 letters of the brand name' };
  const core = brandKey(brand);
  const word = (String(brand).match(/[A-Za-z0-9]{3,}/) || [brand])[0].slice(0, 6); // Notion text search is "contains", so search a short stem
  const since = daysAgo(45);
  const [dealPages, leadPages, vids, logs, drafts, cutPages] = await Promise.all([
    queryAll(DS.deals).catch(() => []),
    queryAll(DS.leads).catch(() => []),
    allVideos().catch(() => ({ videos: [] })),
    queryAll(DS.agentLog, { and: [{ property: 'Time', date: { on_or_after: since } }, { or: [{ property: 'Event', title: { contains: word } }, { property: 'Details', rich_text: { contains: word } }] }] }, { maxPages: 300 }).catch(() => []),
    queryAll('12116e41-602e-431f-9907-3154545889ab', { and: [{ property: 'Status', select: { equals: 'Draft' } }, { property: 'Subject', title: { contains: word } }] }, { maxPages: 50 }).catch(() => []),
    queryAll(DS.tracker, { property: 'Video Title', title: { contains: word } }, { maxPages: 20 }).catch(() => []),
  ]);
  const cr = (c) => !creator || sameCreator(c, creator);
  // The name Harsh uses may be the agency or the contact's company, not the brand ("Narrativegroup" = HoneyBook's
  // agency, dori@narrativegroup.co; "Kudos" = ElevenLabs' agency): match the brand's email domains, CC, billing
  // company and thread subject too, and say how it matched (Nov 16)
  const via = (r, fields) => { for (const f of fields) { const v = brandKey(r[f] || ''); if (v && core.length >= 4 && v.includes(core)) return f; } return null; };
  const dealVia = (r) => (sameBrand(r['Brand Name'], brand) ? null : via(r, ['Brand Email', 'Thread CC', 'Billing Details', 'Thread Subject']));
  const dealsOut = dealPages.map(flatten).filter((r) => (sameBrand(r['Brand Name'], brand) || dealVia(r)) && cr(r.Creator)).map((r) => ({
    ...(dealVia(r) ? { matched_via: `${dealVia(r)} (an agency or contact of ${r['Brand Name']}, not the brand's own name)` } : {}),
    brand: r['Brand Name'], creator: r.Creator || null, stage: r['Deal Stage'] || '(no stage)', final_rate_usd: r['Final Rate USD'] ?? null,
    next_action: r['Next Action'] || null, last_brand_reply: r['Last Brand Reply'] || null, last_our_reply: r['Last Our Reply'] || null,
    script_sent: r['Script Sent Date'] || null, script_approved: r['Script Approved Date'] || null, invoice_sent: r['Invoice Sent Date'] || null,
    deliverables: r.Deliverables || null, deadline: r.Deadline || null, notes: (r['Agent Notes'] || r.Notes || '').slice(0, 400) || null, url: r._url,
  }));
  const leadVia = (r) => (sameBrand(r.Brand, brand) ? null : via(r, ['Brand Email', 'Contact Name', 'Thread Subject', 'Agency']));
  const leadsOut = leadPages.map(flatten).filter((r) => (sameBrand(r.Brand, brand) || leadVia(r)) && cr(r.Creator)).map((r) => ({
    ...(leadVia(r) ? { matched_via: `${leadVia(r)} (an agency or contact of ${r.Brand}, not the brand's own name)` } : {}),
    brand: r.Brand, creator: r.Creator || null, status: r.Status || null, offer: r.Offer || null, budget_usd: r['Budget USD'] ?? null,
    our_ask_usd: r['Ask USD'] ?? r['Quoted USD'] ?? null, agreed_usd: r['Agreed USD'] ?? null, next_step: r['Next Step'] || null,
    last_brand_email: r['Last Brand Email'] || null, last_our_email: r['Last Our Email'] || null, url: r._url,
  }));
  const videosOut = (vids.videos || []).filter((v) => sameBrand(v.title, brand) && cr(v.creator)).map((v) => ({ creator: v.creator, title: v.title, status: v.status, editor: v.editor, post_date: v.post_date, url: v.url }));
  // The edited cuts in EDIT TRACKER: the Frame.io link is THE link to a cut (the Drive folder only holds files).
  // Harsh, Nov 18: "editor made the changes, give me the updated link" got the Drive folder instead of the Frame.io link
  const cutsOut = cutPages.map(flatten).filter((r) => cr(r.Creator)).map((r) => ({ title: r['Video Title'], creator: r.Creator || null, status: r.Status || null, frame_io_link: r['Frame.io Link'] || null, revisions: r.Revisions ?? null, sent_to_brand_at: r['Sent To Brand At'] || null, url: r._url }));
  const emails = logs.map(flatten).filter((r) => brandKey(`${r.Event} ${r.Details || ''}`).includes(core) && cr(r.Creator))
    .sort((a, b) => String(b.Time).localeCompare(String(a.Time))).slice(0, 12)
    .map((r) => ({ time: r.Time, event: r.Event, outcome: r.Outcome || null, creator: r.Creator || null, details: String(r.Details || '').slice(0, 600) }));
  const draftsOut = drafts.map(flatten).filter((r) => brandKey(r.Subject).includes(core)).map((r) => ({ kind: r.Kind, subject: r.Subject, to: r.To, why: r.Why || null, body: String(r.Body || '').slice(0, 2500) || null }));
  const found = dealsOut.length + leadsOut.length + videosOut.length + cutsOut.length + emails.length + draftsOut.length;
  return {
    brand, found_anything: found > 0,
    note: found ? 'Deals = Brand Deals table, leads = creator-inbox negotiations (Chris), emails = what the PM read in the last 45 days (details hold the summary and any feedback). For a script or video card, read_page on its url shows the brief, script and feedback notes.' : 'Nothing under this brand in deals, leads, video cards, emails or drafts. Try another spelling.',
    deals: dealsOut, leads: leadsOut, videos: videosOut, cuts: cutsOut, cuts_note: cutsOut.length ? 'For "the link" / "the updated link" / "the cut" give frame_io_link from cuts (Frame.io keeps every version at the same link). The Drive folder is never the cut link.' : undefined, recent_emails: emails, drafts_waiting: draftsOut,
  };
}

// Creator-inbox negotiations (Chris): new offers, negotiating, waiting on brand, locked
async function leadsList({ creator, status }) {
  const pages = await queryAll(DS.leads).catch(() => []);
  const rows = pages.map(flatten).filter((r) => sameCreator(r.Creator, creator) && (!status || matches(r.Status, status)))
    .filter((r) => !status ? !['Lost', 'Not a fit'].includes(r.Status) : true)
    .sort((a, b) => String(b['Last Brand Email'] || '').localeCompare(String(a['Last Brand Email'] || '')))
    .map((r) => ({ brand: r.Brand, creator: r.Creator || null, status: r.Status || null, offer: r.Offer || null, budget_usd: r['Budget USD'] ?? null, our_ask_usd: r['Ask USD'] ?? r['Quoted USD'] ?? null, next_step: r['Next Step'] || null, last_brand_email: r['Last Brand Email'] || null, url: r._url }));
  return { count: rows.length, leads: rows.slice(0, 40) };
}

// Money still to come in, per creator, from the Revenue page data (sponsor videos x revenue rows x agreed deals)
async function moneyToCollect({ creator }) {
  const { revenueData } = await import('./revenue.js');
  const rev = await revenueData({});
  const rows = (rev.videos || []).filter((v) => !v.paid && sameCreator(v.creator, creator));
  const item = (v) => ({ creator: v.creator, brand: v.deal?.brand || v.brand, video: v.title, amount_usd: v.amount ?? null, amount_from: v.amountFrom === 'deal' ? 'agreed deal rate' : v.amount ? 'revenue row' : 'unknown',
    posted_or_due: v.date || null, invoice_sent: v.invoiced || null, deal_stage: v.deal?.stage || null, expected_payment: v.deal?.expected || null, link: v.link });
  const posted = (v) => /posted/i.test(v.status || '') || v.orphan;
  const invoiced = rows.filter((v) => v.invoiced).map(item);
  const toInvoice = rows.filter((v) => !v.invoiced && posted(v)).map(item);
  const upcoming = rows.filter((v) => !v.invoiced && !posted(v) && v.deal).map(item);
  const sum = (xs) => xs.reduce((n, x) => n + Number(x.amount_usd || 0), 0);
  return {
    creator: creator || 'all creators',
    rule: 'Every item belongs to the creator shown on it. Only report items for the creator the user asked about.',
    invoiced_waiting_for_payment: { total_usd: sum(invoiced), items: invoiced },
    posted_invoice_not_sent: { total_usd: sum(toInvoice), items: toInvoice },
    agreed_not_posted_yet: { total_usd: sum(upcoming), items: upcoming.slice(0, 25) },
    unknown_amounts: [...invoiced, ...toInvoice].filter((x) => !x.amount_usd).length,
  };
}

// What the PM's own emails achieved: deals it negotiated and closed, offers it is still negotiating, what it sent.
// Built from PM OUTBOX (every email it drafted and sent, with the price it offered) joined to the leads and deals.
async function pmResults({ creator, days = 60 }) {
  const since = daysAgo(Math.min(Math.max(Number(days) || 60, 1), 365));
  const sent = await queryAll('12116e41-602e-431f-9907-3154545889ab', { and: [{ property: 'Status', select: { equals: 'Sent' } }, { timestamp: 'created_time', created_time: { on_or_after: since } }] }).catch(() => []);
  const leadPages = await queryAll(DS.leads).catch(() => []);
  const leads = new Map(leadPages.map((p) => [p.id, flatten(p)]));
  const byKind = {};
  const perLead = new Map();
  for (const p of sent) {
    const r = flatten(p);
    if (creator && !sameCreator(r.Creator, creator)) continue;
    const kind = r.Kind || 'Other';
    byKind[kind] = (byKind[kind] || 0) + 1;
    const leadId = (p.properties?.Lead?.relation || [])[0]?.id;
    if (!leadId) continue;
    const price = Number((String(r.Why || '').match(/\[price:(\d+)\]/) || [])[1] || 0) || null;
    const steps = perLead.get(leadId) || [];
    steps.push({ kind, price_usd: price, sent: r['Sent At'] || r._created });
    perLead.set(leadId, steps);
  }
  const closed = [], negotiating = [], lostAfterQuote = [];
  for (const [id, steps] of perLead) {
    const l = leads.get(id);
    if (!l) continue;
    steps.sort((a, b) => String(a.sent).localeCompare(String(b.sent)));
    const path = steps.filter((x) => x.kind !== 'Lead follow-up' || x.price_usd).map((x) => `${x.kind}${x.price_usd ? ' $' + x.price_usd.toLocaleString('en-US') : ''} (${String(x.sent).slice(0, 10)})`);
    const nudges = steps.filter((x) => x.kind === 'Lead follow-up').length;
    const item = { brand: l.Brand, creator: l.Creator || 'Chris', status: l.Status || null, agreed_usd: l['Agreed USD'] ?? null, our_ask_usd: l['Ask USD'] ?? null, what_we_sent: path, follow_up_nudges: nudges, next_step: l['Next Step'] || null };
    const closedByPm = steps.some((x) => x.kind === 'Close deal') || (l.Status === 'Locked' && steps.some((x) => ['Quote', 'Counter', 'Rate hold'].includes(x.kind)));
    if (closedByPm && (l.Status === 'Locked' || l['Agreed USD'])) closed.push(item);
    else if (['Lost', 'Not a fit'].includes(l.Status)) { if (steps.some((x) => ['Quote', 'Counter', 'Rate hold'].includes(x.kind))) lostAfterQuote.push(item); }
    else negotiating.push(item);
  }
  const statusCounts = {};
  for (const l of leads.values()) if (!creator || sameCreator(l.Creator, creator)) statusCounts[l.Status || 'Unknown'] = (statusCounts[l.Status || 'Unknown'] || 0) + 1;
  const total = closed.reduce((n, x) => n + Number(x.agreed_usd || x.our_ask_usd || 0), 0);
  return {
    period: `emails sent since ${since}`, creator: creator || 'all creators',
    closed_by_the_pm: { count: closed.length, total_agreed_usd: total, deals: closed },
    still_negotiating: { count: negotiating.length, leads: negotiating.slice(0, 20) },
    lost_after_we_quoted: { count: lostAfterQuote.length, brands: lostAfterQuote.map((x) => x.brand).slice(0, 20) },
    emails_sent_by_kind: byKind,
    all_creator_inbox_leads_by_status: statusCounts,
    note: 'Leads marked Locked without any quote, counter or close sent by the PM were closed before the automation (imported history), not by it.',
  };
}

const IMPL = {
  search_brain: async ({ query }) => { const { searchBrain } = await import('./brainsearch.js'); const r = searchBrain(query); if (r.results.length || r.links.length) return r; notion('POST', '/pages', { parent: { data_source_id: DS.agentLog }, properties: { Event: { title: [{ type: 'text', text: { content: `Brain gap · ${String(query).slice(0, 180)}` } }] } } }).catch(() => {}); return { results: [], note: 'Nothing in the second brain for that. Try a brand, creator or system name.' }; },
  pm_results: pmResults,
  query_data: async (a) => (await import('./querydata.js')).queryData(a || {}),
  payments_received: async (a) => {
    const P = await import('./paidstats.js');
    const s = await P.paymentsIn(a || {});
    return { ...s, reply: P.formatPaid(s, s.from === s.to ? `on ${s.from}` : `from ${s.from} to ${s.to}`) };
  },
  videos_added: async (a) => (await import('./reelstats.js')).reelsAdded(a || {}),
  money_to_collect: moneyToCollect,
  find_brand: findBrand,
  leads: leadsList,
  money_summary: moneySummary,
  deals,
  pipeline,
  team_activity: teamActivity,
  editor_output: editorOutput,
  agent_log: agentLog,
  search_notion: searchNotion,
  read_page: readPage,
  remember,
  forget,
};

export async function runTool(name, input, ctx = {}) {
  const fn = IMPL[name];
  if (!fn) return { error: `Unknown tool ${name}` };
  try {
    return await fn(input || {}, ctx);
  } catch (e) {
    return { error: String(e.message || e).slice(0, 400) };
  }
}
