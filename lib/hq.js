// HQ: one live snapshot of the whole agency for the dashboard tab.
// Everything is computed here from Notion, nothing from the AI, so it costs nothing to load.
import { notion, plain } from './notion.js';
import { allVideos, dealsSummary, moneySummary, editorOutput, agentLog, todayIST, istStamp, DS, LATE_WINDOW, BOARDS } from './tools.js';
import { flatten } from './notion.js';
import { OUTBOX_DS } from './outbox.js';
import { moneyChase } from './money.js';
import { openDeals } from './briefs.js';
import { CREATOR_DOMAINS as CREATOR_DOMAINS_STR } from './creatordomains.js';

// Up to `max` pages of a query (100 rows each), as one { results } like a single query
async function pagesOf(ds, body, max = 3) {
  const results = []; let cursor;
  for (let i = 0; i < max; i++) {
    const r = await notion('POST', `/data_sources/${ds}/query`, { page_size: 100, ...body, ...(cursor ? { start_cursor: cursor } : {}) });
    results.push(...(r.results || []));
    if (!r.has_more) break; cursor = r.next_cursor;
  }
  return { results };
}

const STAGES = ['Scripting', 'Filming', 'Editing', 'Review', 'Ready'];

const addDays = (d, n) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
// Each part gets a time limit: a slow Notion read shows that part as missing instead of holding the whole page
const safe = async (p, fallback, ms = 30000) => {
  let t;
  try { return await Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('took too long')), ms); })]); }
  catch (e) { return Array.isArray(fallback) ? fallback : (fallback instanceof Map ? fallback : { ...fallback, _error: String(e.message || e).slice(0, 160) }); }
  finally { clearTimeout(t); }
};

let cache = null;

// AI spend this month, split by creator: email reading (Agent Log) + email writing (Outbox). Cached 30 min.
let costCache = null;
export async function aiCosts({ fresh = false } = {}) {
  if (!fresh && costCache && Date.now() - costCache.at < 30 * 60e3) return costCache.data;
  const { queryAll } = await import('./notion.js');
  const monthStart = todayIST().slice(0, 8) + '01';
  const since = new Date(Date.parse(monthStart + 'T00:00:00+05:30')).toISOString();
  const by = {};
  const add = (who, kind, n) => { const k = who || 'Unassigned'; by[k] = by[k] || { reading: 0, writing: 0 }; by[k][kind] += Number(n || 0); };
  const logs = await queryAll(DS.agentLog, { and: [{ property: 'Time', date: { on_or_after: since } }, { property: 'Cost USD', number: { greater_than: 0 } }] }, { useCache: false }).catch(() => []);
  for (const p of logs) add(plain(p.properties?.Creator), 'reading', plain(p.properties?.['Cost USD']));
  const drafts = await queryAll(OUTBOX_DS, { and: [{ timestamp: 'created_time', created_time: { on_or_after: since } }, { property: 'Cost USD', number: { greater_than: 0 } }] }, { useCache: false }).catch(() => []);
  for (const p of drafts) add(plain(p.properties?.Creator), 'writing', plain(p.properties?.['Cost USD']));
  const r2 = (n) => Math.round(n * 100) / 100;
  const raw = Object.values(by).reduce((n, v) => n + v.reading + v.writing, 0);
  const creators = Object.entries(by).map(([name, v]) => ({ name, reading: r2(v.reading), writing: r2(v.writing), total: r2(v.reading + v.writing), raw: v.reading + v.writing })).sort((a, b) => b.raw - a.raw);
  const data = { month: monthStart.slice(0, 7), total: r2(raw), creators, emailsRead: logs.length, draftsWritten: drafts.length };
  costCache = { at: Date.now(), data };
  return data;
}

export async function buildHQ({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cache.at < 45_000) return cache.data;
  const today = todayIST();
  const monthStart = today.slice(0, 8) + '01';
  const weekAgo = addDays(today, -6);
  const weekAhead = addDays(today, 6);

  const [vids, dealsR, moneyR, money30, edWeek, edToday, logR, drafts, helpR, chase, openD, intakeR, leadsR, mailR, contactsMap] = await Promise.all([
    safe(allVideos({ quick: true }), { videos: [], errors: [] }, 40000),
    safe(dealsSummary({}), { by_stage: {}, deals: [], overdue_invoices: [], actions_due: [] }),
    safe(moneySummary({ from: monthStart, to: today }), { totals: {}, creators: [] }),
    safe(moneySummary({ from: addDays(today, -29), to: today, include_items: true }), { totals: {}, creators: [], items: [] }),
    safe(editorOutput({ from: weekAgo, to: today, include_videos: false }), { editors: [], totals: {} }),
    safe(editorOutput({ from: today, to: today, include_videos: false }), { editors: [], totals: {} }),
    safe(agentLog({ days: 7 }), { recent: [], ai_cost_usd: 0, events: 0 }),
    safe(notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 100, filter: { property: 'Status', select: { equals: 'Draft' } } }), { results: [] }),
    // emails the PM couldn't place (no deal / no creator); tick the log row's Outcome to anything else once sorted
    safe(notion('POST', `/data_sources/${DS.agentLog}/query`, { page_size: 20, filter: { and: [{ property: 'Outcome', select: { equals: 'Needs approval' } }, { property: 'Time', date: { on_or_after: addDays(today, -14) } }] }, sorts: [{ property: 'Time', direction: 'descending' }] }), { results: [] }),
    safe(moneyChase(), { needs_invoice: [], awaiting_payment: [], cut_pending: [], quiet: [], reply_needed: [], totals: {} }),
    safe(openDeals(), []),
    safe(import('./board.js').then((m) => m.intakeRowsOpen()), []),
    safe(import('./leads.js').then((m) => m.leadsBoard()), { columns: [], total: 0 }),
    // Every email in or out of a brand thread in the last 6 days (Agent Log), so Active brands knows who is still in touch
    safe(pagesOf(DS.agentLog, { filter: { and: [{ property: 'Email Date', date: { on_or_after: addDays(today, -21) } }, { property: 'From Side', select: { is_not_empty: true } }] }, sorts: [{ property: 'Email Date', direction: 'descending' }] }, 4), { results: [] }),
    import('./contacts.js').then((m) => m.loadContacts()).catch(() => new Map()),
  ]);

  const videos = vids.videos || [];
  // The Deals board is loaded separately so a problem there can never take HQ down
  const boardMod = await import('./board.js').catch((e) => ({ error: e.message }));

  // ---- posting schedule: overdue + today + next 6 days ----
  const slim = (v) => ({ creator: v.creator, title: v.title || 'Untitled', stage: v.stage, status: v.status, editor: v.editor, sponsor: v.sponsor, trial: v.trial, url: v.url, date: v.post_date ? v.post_date.slice(0, 10) : null });
  // Only the last LATE_WINDOW days count as late. Older cards are stale boards (posted but never moved), so they're ignored.
  const lateFrom = addDays(today, -LATE_WINDOW);
  // cards dated before the window are left out everywhere on HQ (schedule, pipeline, editor load, counts)
  // A card with no post date only counts if someone touched it in the last 21 days; older undated cards are forgotten ideas
  const freshUndated = (v) => !v.post_date && v.edited && String(v.edited).slice(0, 10) >= addDays(today, -21);
  const live = videos.filter((v) => v.stage !== 'Posted' && (v.post_date ? v.post_date.slice(0, 10) >= lateFrom : freshUndated(v)));
  const overdue = live.filter((v) => v.post_date && v.post_date.slice(0, 10) < today && v.post_date.slice(0, 10) >= lateFrom)
    .map((v) => ({ ...slim(v), days_late: Math.round((new Date(today) - new Date(v.post_date.slice(0, 10))) / 864e5) }))
    .sort((a, b) => b.days_late - a.days_late);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    const items = videos.filter((v) => v.post_date && v.post_date.slice(0, 10) === d).map(slim)
      .sort((a, b) => STAGES.indexOf(b.stage) - STAGES.indexOf(a.stage));
    days.push({ date: d, items });
  }
  const todayItems = days[0].items;

  // ---- pipeline per creator ----
  const byCreator = {};
  for (const v of live) {
    if (!STAGES.includes(v.stage)) continue;
    const c = (byCreator[v.creator] ||= { creator: v.creator, total: 0, ...Object.fromEntries(STAGES.map((s) => [s, 0])) });
    c[v.stage]++; c.total++;
  }
  const pipeline = Object.values(byCreator).sort((a, b) => b.total - a.total);
  const stageTotals = Object.fromEntries(STAGES.map((s) => [s, pipeline.reduce((n, c) => n + c[s], 0)]));

  // ---- editor load (live cards assigned per editor) + output ----
  const load = {};
  for (const v of live) {
    if (!v.editor || !['Editing', 'Review'].includes(v.stage)) continue;
    const e = (load[v.editor] ||= { editor: v.editor, editing: 0, review: 0 });
    if (v.stage === 'Review') e.review++; else e.editing++;
  }
  const outWeek = Object.fromEntries((edWeek.editors || []).map((e) => [e.editor, e]));
  const outToday = Object.fromEntries((edToday.editors || []).map((e) => [e.editor, e.delivered]));
  const names = [...new Set([...Object.keys(load), ...Object.keys(outWeek)])].filter((n) => n && n !== '(no editor)');
  const editors = names.map((n) => ({
    editor: n,
    editing: load[n]?.editing || 0,
    review: load[n]?.review || 0,
    delivered_today: outToday[n] || 0,
    delivered_week: outWeek[n]?.delivered || 0,
    changes_week: outWeek[n]?.changes_requested_in_period || 0,
    avg_edit_hours: outWeek[n]?.avg_edit_hours ?? null,
  })).sort((a, b) => b.delivered_week - a.delivered_week || (b.editing + b.review) - (a.editing + a.review));

  // ---- brand deals ----
  const dealRows = dealsR.deals || [];
  const attention = [];
  for (const d of dealRows) {
    const why = [];
    if (d.needs_check) why.push('needs your check');
    if (d.invoice_overdue_days > 0) why.push(`invoice ${d.invoice_overdue_days}d overdue`);
    if (d.days_waiting_on_brand >= 3) why.push(`brand quiet ${d.days_waiting_on_brand}d`);
    if (why.length) attention.push({ brand: d.brand, creator: d.creator, stage: d.stage, why: why.join(' · '), url: d.url });
  }

  // ---- emails the PM needs help placing ----
  const unplaced = (helpR.results || []).map((p) => ({ ...flatten(p), _url: p.url }))
    .filter((r) => /^(unmatched|brief needs)/i.test(r.Event || ''))
    .map((r) => ({ event: String(r.Event).replace(/^Unmatched [a-z_]+:\s*/i, '').replace(/^Brief needs a creator:\s*/i, 'Brief: '), creator: r.Creator || null, time: r.Time, url: r._url, details: String(r.Details || '').split('\n').slice(1, 4).join(' ').replace(/\*\*/g, '').slice(0, 200) }));

  // ---- bot activity ----
  const activity = (logR.recent || []).slice(0, 12).map((r) => ({ time: r.time, event: r.event, area: r.area, outcome: r.outcome, creator: r.creator }));

  // ---- Overview page (the HQ design): this week, per creator, today's posts, money. All from data already loaded ----
  const dow = new Date(today + 'T00:00:00Z').getUTCDay();
  const weekStart = addDays(today, -((dow + 6) % 7)), weekEnd = addDays(weekStart, 6);
  const pd = (v) => (v.post_date ? v.post_date.slice(0, 10) : null);
  const inWeek = videos.filter((v) => pd(v) && pd(v) >= weekStart && pd(v) <= weekEnd && v.stage !== 'Archived');
  const isDone = (v) => v.stage === 'Posted' || /scheduled/i.test(v.status || ''); // scheduled on the platform = will go out on its own
  const timeIST = (v) => (v.post_date && v.post_date.length > 10 ? new Date(Date.parse(v.post_date) + 5.5 * 36e5).toISOString().slice(11, 16) : null);
  const crNames = [...new Set([...inWeek.map((v) => v.creator), ...pipeline.map((c) => c.creator)])].filter(Boolean);
  const creatorsWeek = crNames.map((name) => {
    const mine = inWeek.filter((v) => v.creator === name);
    const dueSoFar = mine.filter((v) => pd(v) <= today).length;
    const posted = mine.filter(isDone).length;
    const late = overdue.filter((v) => v.creator === name).length;
    const todayOpen = todayItems.filter((v) => v.creator === name && v.stage !== 'Ready' && v.stage !== 'Posted').length;
    const health = late ? 'bad' : (todayOpen || posted < dueSoFar) ? 'warn' : 'ok';
    return { name, planned: mine.length, posted, late, health, live: byCreator[name]?.total || 0 };
  }).sort((a, b) => b.planned - a.planned || b.live - a.live || a.name.localeCompare(b.name));
  const nextWeekDates = (v) => pd(v) && pd(v) >= today && pd(v) <= weekAhead;
  const unscripted = live.filter((v) => nextWeekDates(v) && (v.stage === 'Scripting' || v.stage === 'Idea'));
  const overdueInv = dealsR.overdue_invoices || [];
  const lastEvent = (logR.recent || [])[0]?.time || null;
  const overview = {
    week: { start: weekStart, end: weekEnd, planned: inWeek.length, posted: inWeek.filter(isDone).length },
    in_production: STAGES.reduce((n, s) => n + (stageTotals[s] || 0), 0),
    posted_week_all: inWeek.filter(isDone).length,
    today_posts: todayItems.map((v) => ({ ...v, time: timeIST(videos.find((x) => x.url === v.url) || {}) })).sort((a, b) => String(a.time || '99').localeCompare(String(b.time || '99'))),
    unscripted_next7: unscripted.length,
    unscripted_names: [...new Set(unscripted.map((v) => v.creator))].slice(0, 3),
    creators: creatorsWeek,
    deals_open: dealsR.count ?? dealRows.length,
    deals_waiting_brand: dealRows.filter((d) => d.days_waiting_on_brand > 0).length,
    money30: (() => {
      const items = money30.items || [];
      const paidItems = items.filter((i) => i.paid);
      return {
        received: paidItems.reduce((n, i) => n + Number(i.amount_usd || 0), 0),
        received_videos: paidItems.length,
        cut: Math.round(paidItems.reduce((n, i) => n + Number(i.cut_usd || 0), 0) * 100) / 100,
        awaiting: chase.totals?.awaiting_usd || 0, awaiting_n: (chase.awaiting_payment || []).length,
        to_invoice: chase.totals?.needs_invoice_usd || 0, to_invoice_n: (chase.needs_invoice || []).length,
      };
    })(),
    money: { gross: moneyR.totals?.gross_usd || 0, paid: moneyR.totals?.paid_usd || 0, unpaid: moneyR.totals?.unpaid_usd || 0, cut: moneyR.totals?.noocap_cut_usd || 0, overdue_count: overdueInv.length, overdue_usd: overdueInv.reduce((n, i) => n + Number(i.amount || 0), 0) },
    agent: { events_week: logR.events || 0, events_capped: !!logR.events_capped, cost_week: logR.ai_cost_usd || 0, last_event: lastEvent },
  };

  const data = {
    today,
    overview,
    generated_at: new Date().toISOString(),
    kpis: {
      posting_today: todayItems.length,
      ready_today: todayItems.filter((v) => v.stage === 'Ready' || v.stage === 'Posted').length,
      overdue: overdue.length,
      in_edit: stageTotals.Editing,
      in_review: stageTotals.Review,
      ready: stageTotals.Ready,
      delivered_today: edToday.totals?.delivered || 0,
      delivered_week: edWeek.totals?.delivered || 0,
      approvals: (drafts.results || []).filter((p) => !p.in_trash).length,
      open_deals: dealRows.length,
      month_gross_usd: moneyR.totals?.gross_usd || 0,
      month_unpaid_usd: moneyR.totals?.unpaid_usd || 0,
      month_cut_usd: moneyR.totals?.noocap_cut_usd || 0,
      ai_cost_week_usd: logR.ai_cost_usd || 0,
    },
    schedule: { overdue: overdue.slice(0, 12), days },
    pipeline: { stages: STAGES, creators: pipeline, totals: stageTotals },
    editors,
    deals: {
      by_stage: dealsR.by_stage || {},
      attention: attention.slice(0, 10),
      unplaced,
      overdue_invoices: dealsR.overdue_invoices || [],
    },
    money: { month: monthStart.slice(0, 7), totals: moneyR.totals || {}, creators: (moneyR.creators || []).slice(0, 8) },
    ...(() => { const active = activeBrands(Array.isArray(openD) ? openD : [], videos, today, mailTouch(mailR)); return { active, chase: invoicePlan(chase, active, Array.isArray(openD) ? openD : [], today) }; })(),
    leads: leadsR,
    health: (() => { try { return [...dataHealth(Array.isArray(openD) ? openD : [], videos, contactsMap, BOARDS), ...noDealWaiting(activeBrands(Array.isArray(openD) ? openD : [], videos, today, mailTouch(mailR)))]; } catch (e) { return [{ brand: 'Data checks', creator: '', why: 'failed: ' + String(e.message).slice(0, 120), url: '' }]; } })(),
    board: (() => {
      // drafts with brand names for deal-less replies
      const ds = (drafts.results || []).filter((p) => !p.in_trash).map((p) => {
        const g = (n) => plain(p.properties?.[n]);
        const to = g('To') || '';
        return { id: p.id, kind: g('Kind'), creator: g('Creator') || null, dealId: p.properties?.Deal?.relation?.[0]?.id || null, created: p.created_time, brand: ((g('Why') || '').match(/^(.+?) asked:/) || [])[1] || (to.split('@')[1] || '').split('.')[0] || 'Brand' };
      });
      try { if (boardMod.error) throw new Error('board.js missing in lib: ' + boardMod.error); return boardMod.buildBoard({ deals: Array.isArray(openD) ? openD : [], drafts: ds, videos, intake: Array.isArray(intakeR) ? intakeR : [], chase, today }); } catch (e) { return { columns: [], total: 0, error: String(e.message).slice(0, 160) }; }
    })(),
    activity,
    errors: [...(vids.errors || []), ...['_error'].flatMap((k) => [dealsR, moneyR, edWeek, logR, drafts, chase].map((x) => x[k]).filter(Boolean))],
  };
  // A copy with parts missing (Notion was too slow) is only kept for 15 seconds, so the next load soon tries again
  cache = { at: (data.errors || []).length ? Date.now() - 30_000 : Date.now(), data };
  return data;
}

// ---- Active brands: deals we've won, one row each, with where the video is and who has it ----
const WON = ['Price Agreed', 'Signed', 'Brief Received', 'Script Sent', 'Script Approved', 'In Production', 'Submitted', 'Approved', 'Posted', 'Invoiced'];
// 6.5- Ready to Edit (added 9 Nov 2026): filmed, footage is in, waiting for the editor. parseInt reads it as 6.
const READY_EDIT = /^\s*6\.5/;
const STEPS = ['Brief', 'Script', 'Script OK', 'Filming & editing', 'Video OK', 'Posted', 'Paid'];
const pid = (u) => (String(u || '').match(/[0-9a-f]{32}/i) || [''])[0].toLowerCase();
// What the video card says. The card is the team's real work, so it wins over the deal stage whenever there is one.
function cardStep(n, v) {
  if (n === 12) return { step: 5, doing: 'Posted, invoice to raise', who: v.creator || 'Creator' };
  if (n === 10 || n === 11) return { step: 4, doing: 'Video approved, ready to post', who: v.creator || 'Creator' };
  if (n === 9) return { step: 3, doing: 'Video with the brand for review', who: 'Brand' };
  if (n === 8) return { step: 3, doing: 'Editor making changes', who: v.editor || 'Editor' };
  if (n === 7) return { step: 3, doing: 'In edit', who: v.editor || 'Editor' };
  if (n === 6 && READY_EDIT.test(String(v.status || ''))) return { step: 3, doing: 'Filmed, ready to edit', who: v.editor || 'Editor' };
  if (n === 6) return { step: 3, doing: 'To film', who: v.creator || 'Creator' };
  if (n === 5) return { step: 2, doing: 'Script with the brand', who: 'Brand' };
  if (n >= 1 && n <= 4) return { step: 1, doing: 'Script being written', who: 'The script writer' };
  return null;
}
const brandKey = (s) => String(s || '').toLowerCase().replace(/[×x]\s*\w+\s*$/i, '').replace(/\b(ai|inc|llc|ltd|app|the|team|io|hq|ugc|video|reel|sponsor)\b/g, '').replace(/[^a-z0-9]+/g, '');
const LATE_DAYS = 5;
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
// Brand → last email date in either direction, from Agent Log event titles ("brand reply: Capcut × Brad", "Lead · we replied: Re: … CapCut …")
// What the brand's email needs from us: the PM's "We owe:" line, else its one-line summary of the email
// A brand email that only updates us ("still waiting on our team's approval", "thanks!") needs no answer, so it
// must not put the ball in our court. The PM marks those "|| No reply needed"; older rows say so in the reason.
const NO_REPLY = /\|\|\s*No reply needed|not a request for (action|anything)|no (reply|response|action) (is )?(needed|required)|status update, not a request|just an acknowledg/i;
function oweOf(rule) {
  const r = String(rule || '');
  const owe = (r.match(/\|\|\s*We owe:\s*(.+?)(\s*\|\||$)/) || [])[1];
  if (owe) return { owe: owe.trim() };
  if (NO_REPLY.test(r)) return { noReply: true };
  return {};
}
function mailTouch(r) {
  const out = [];
  for (const p of r?.results || []) {
    const ev = (p.properties?.Event?.title || []).map((t) => t.plain_text).join('');
    const at = p.properties?.['Email Date']?.date?.start;
    if (ev && at) out.push({ text: brandKey(ev), ev, creator: p.properties?.Creator?.select?.name || null, at: new Date(Date.parse(at) + 5.5 * 36e5).toISOString().slice(0, 10), ts: istStamp(Date.parse(at)), side: p.properties?.['From Side']?.select?.name || null, thread: (p.properties?.['Thread ID']?.rich_text || []).map((t) => t.plain_text).join('').trim() || null, ...oweOf((p.properties?.Rule?.rich_text || []).map((t) => t.plain_text).join('')), deals: (p.properties?.Deal?.relation || []).map((x) => x.id.replace(/-/g, '')) });
  }
  return out;
}
// One plain sentence per brand: what happened last, who has the ball, and for how long.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dd = (x) => { const s = String(x || '').slice(0, 10); return s ? `${Number(s.slice(8, 10))} ${MON[Number(s.slice(5, 7)) - 1]}` : ''; };
// What the brand asked for, from the Agent Log event of their email ("script changes: Tripo 3D × Lindsay")
const ASKED = [[/^script changes/i, 'asked for a revised script'], [/^video feedback/i, 'sent feedback on the video'], [/^brief/i, 'sent the brief'], [/^script approved/i, 'approved the script'], [/^payment/i, 'confirmed payment'], [/^price agreed/i, 'confirmed the rate']];
// Did the brand's email come after ours? Exact times when both have them; otherwise by India date (same day = answered)
const after = (b, o) => (String(b).length > 10 && String(o).length > 10 ? Date.parse(b) > Date.parse(o) : String(b).slice(0, 10) > String(o).slice(0, 10));
const askedOf = (ev) => (ASKED.find(([re]) => re.test(ev || '')) || [null, 'wrote'])[1];
// The deal's Next Action says we're waiting on the brand ("Waiting for Iddo to approve the topic") before filming
function waitsOnBrand(d, n) {
  const na = String(d?.nextAction || '').trim();
  if (!(isNaN(n) || n < 6) || !/^waiting (for|on) /i.test(na)) return false;
  if (/shreya|script ?writer|editor|film|edit|\bwe\b|\bus\b/i.test(na)) return false;
  const first = String(d?.creator || '').split(' ')[0];
  return !(first && new RegExp('\\b' + first + '\\b', 'i').test(na));
}
function storyOf(d, v, n, today, unanswered = []) {
  const brandName = d ? d.brand : String(v?.title || 'The brand').replace(/\s*[×x]\s*\w+.*$/i, '');
  const creator = d?.creator || v?.creator || 'the creator';
  const editor = v?.editor ? String(v.editor).replace(/^\w/, (c) => c.toUpperCase()).replace(/\B\w+/g, (w) => w.toLowerCase()) : 'The editor';
  const since = (x) => (x ? Math.max(0, daysBetween(String(x).slice(0, 10), today)) : null);
  const on = (x) => (x ? ` on ${dd(x)}` : '');
  // Full stamps when we have them ("…T04:41+05:30"), so a same-day reply counts; days and dates use the India date
  const LO = d?.lastOur ? String(d.lastOur) : null, LB = d?.lastBrand ? String(d.lastBrand) : null;
  const lo = LO ? LO.slice(0, 10) : null, lb = LB ? LB.slice(0, 10) : null;
  const chased = d?.followUps ? ` We've followed up ${d.followUps === 1 ? 'once' : d.followUps + ' times'}.` : '';
  const brand = (say, from) => ({ say: say + chased, on: 'Brand', days: since(from) });
  const us = (say, who, from) => ({ say, on: who, days: since(from) });
  const stage = d?.stage || '';
  if (d && /^On hold/i.test(d.nextAction || '')) return brand(`Paused at the brand's request.`, lb || lo);
  if (stage === 'Invoiced') return brand(`Invoice sent${on(d.invoiceSent || lo)}. Waiting for payment.`, d.invoiceSent || lo);
  // WhatsApp deals: the creator talks to the brand, there's no email to answer, so the card says where it stands
  if (d?.channel !== 'WhatsApp' && LB && (!LO || after(LB, LO)) && since(lb) <= 30) {
    // Count from the FIRST brand email we haven't answered, not their latest chaser
    const first = unanswered[0], more = unanswered.length - 1;
    const from = first?.at || lb;
    const what = first ? askedOf(first.ev) : 'wrote';
    const chased = more > 0 ? ` and chased ${more === 1 ? 'again' : more + ' more times'}${more === 1 && unanswered[1].at !== first.at ? on(unanswered[1].at) : ''}` : '';
    // What's pending from us: the "we owe" lines of their unanswered emails (newest first), else what their last email said
    const owes = [...new Set(unanswered.map((m) => m.owe).filter(Boolean).reverse())];
    const pending = owes.length ? owes.slice(0, 2).join(' · ') : '';
    return { ...us(`${brandName} ${what}${on(from)}${chased}. We haven't replied yet.`, 'Us', from), chased: more, pending };
  }
  // The deal says we're waiting on the brand ("Waiting for Iddo to approve the topic"): that beats a card still
  // sitting at script draft, because the script can't start until they answer
  if (waitsOnBrand(d, n)) return brand(String(d.nextAction).trim().replace(/\.?$/, '.'), lo || lb);
  if (n === 12 || (!v && stage === 'Posted')) return us(`Video is live. Invoice still to send.`, 'Us', v?.edited);
  if (n === 10 || n === 11 || (!v && stage === 'Approved')) return us(`Video approved by the brand. Ready to post.`, creator, v?.edited);
  if (n === 9 || (!v && stage === 'Submitted')) return brand(`Video sent to the brand${on(lo)}. Waiting for their OK.`, lo);
  if (n === 8) return us(`Brand asked for video changes. ${editor} is making them.`, editor === 'The editor' ? 'Editor' : editor, v?.edited);
  if (n === 7 || (!v && stage === 'In Production')) return us(`${editor} is editing the video.`, editor === 'The editor' ? 'Editor' : editor, v?.edited);
  if (n === 6 && v && READY_EDIT.test(String(v.status || ''))) return us(`Filmed. Footage is in and it's ready for ${editor === 'The editor' ? 'an editor' : editor} to start.`, editor === 'The editor' ? 'Editor' : editor, v?.edited);
  if (n === 6 || (!v && stage === 'Script Approved')) return us(`Script approved${on(d?.scriptApproved)}. Waiting for ${creator} to film.`, creator, d?.scriptApproved || v?.edited);
  if (n === 5 || (!v && stage === 'Script Sent')) return brand(`Script sent${on(d?.scriptSent || lo)}. Waiting for the brand's OK.`, d?.scriptSent || lo);
  if (n >= 1 && n <= 4 && (d?.scriptSent || /revis|updat/i.test(d?.nextAction || ''))) return us(`Brand asked for script changes. The script writer is updating the script.`, 'The script writer', lb || v?.edited);
  if ((n >= 1 && n <= 4) || stage === 'Brief Received') return us(`Brief is in. The script writer is writing the script.`, 'The script writer', v?.edited);
  return brand(`Deal agreed. Waiting for the brand to send the brief.`, lb || lo);
}
export function activeBrands(deals, videos, today, mail = []) {
  const touched = (brand, creator) => { const k = brandKey(String(brand || '').replace(/\s*-\s*\d+\s*$/, '')); if (k.length < 3) return null; const hit = mail.filter((m) => m.text.includes(k) && (!m.creator || !creator || m.creator.toLowerCase() === String(creator).toLowerCase())).map((m) => m.at).sort().pop(); return hit || null; };
  const vById = {};
  for (const v of videos) vById[pid(v.url) || String(v.id || '').replace(/-/g, '')] = v;
  const used = new Set();
  const rows = [];
  const num = (v) => (v ? parseInt(String(v.status), 10) : NaN);
  for (let d of deals) {
    if (!WON.includes(d.stage) || d.paused === true && !/^On hold/i.test(d.nextAction || '')) continue;
    let v = vById[pid(d.linkedVideo)] || null;
    // A repeat deal still linked to last campaign's posted video: that card is history, not this deal's video
    if (v && num(v) === 12 && !['Posted', 'Invoiced'].includes(d.stage)) v = null;
    // No card linked yet: find this brand's open sponsor card on the creator's board
    if (!v) {
      const key = brandKey(d.brand);
      if (key.length >= 3) v = videos.find((x) => (x.sponsor || /\s×\s/.test(x.title || '')) && !used.has(x.url) && num(x) >= 1 && num(x) <= 11 && (!d.creator || !x.creator || String(x.creator).toLowerCase() === String(d.creator).toLowerCase()) && brandKey(x.title).includes(key)) || null;
    }
    if (v) used.add(v.url);
    const n = num(v);
    let step = 0, doing = 'Waiting for the brief', who = 'Brand';
    const fromCard = v ? cardStep(n, v) : null;
    if (d.stage === 'Invoiced') { step = 5; doing = 'Invoiced, waiting for payment'; who = 'Brand'; }
    else if (fromCard) ({ step, doing, who } = fromCard);
    else if (d.stage === 'Posted') { step = 5; doing = 'Posted, invoice to raise'; who = d.creator || 'Creator'; }
    else if (d.stage === 'Approved') { step = 4; doing = 'Video approved, ready to post'; who = d.creator || 'Creator'; }
    else if (d.stage === 'Submitted') { step = 3; doing = 'Video with the brand for review'; who = 'Brand'; }
    else if (d.stage === 'Script Approved' || d.stage === 'In Production') { step = 3; doing = 'To film'; who = d.creator || 'Creator'; }
    else if (d.stage === 'Script Sent') { step = 2; doing = 'Script with the brand'; who = 'Brand'; }
    else if (d.stage === 'Brief Received') { step = 1; doing = 'Script being written'; who = 'The script writer'; }
    if (/^On hold/i.test(d.nextAction || '')) { doing = 'On hold at the brand\'s request'; who = 'Brand'; }
    else if (waitsOnBrand(d, n)) { doing = String(d.nextAction).trim(); who = 'Brand'; }
    const post = v?.post_date ? String(v.post_date).slice(0, 10) : d.deadline ? String(d.deadline).slice(0, 10) : null;
    // Late = the ball is in our court for more than 5 days: the brand wrote and we haven't answered, or our team is
    // holding it (script, filming, edit) and nothing has moved. A post date passing while we wait on the brand isn't late.
    // The email log is the record of every email on this deal's thread: if it saw a later email than the deal
    // recorded (a reply sent by hand from Gmail, a creator's inbox), it wins
    const later = (a, b) => (!a ? b : !b ? a : Date.parse(b) > Date.parse(a) ? b : a);
    const onThread = d.threadId ? mail.filter((m) => m.thread === d.threadId && m.ts && !/^(Lead added|Skipped)/i.test(m.ev || '')) : [];
    const logLast = (side) => onThread.filter((m) => m.side === side).map((m) => m.ts).sort((a, b) => Date.parse(a) - Date.parse(b)).pop() || null;
    d = { ...d, lastBrand: later(d.lastBrand, logLast('brand')), lastOur: later(d.lastOur, logLast('ours')) };
    const LB = d.lastBrand ? String(d.lastBrand) : null, LO = d.lastOur ? String(d.lastOur) : null;
    const lb = LB ? LB.slice(0, 10) : null, lo = LO ? LO.slice(0, 10) : null;
    let brandLast = d.channel !== 'WhatsApp' && !!LB && (!LO || after(LB, LO));
    // The brand's emails since our last reply, oldest first (Agent Log, linked to this deal or naming the brand)
    const dk = String(d.id || '').replace(/-/g, ''), bk = brandKey(String(d.brand || '').replace(/\s*-\s*\d+\s*$/, ''));
    const mine = (m) => (m.deals || []).length ? m.deals.includes(dk) : !/^(Lead|Skipped|Unmatched)/i.test(m.ev || '') && bk.length >= 3 && m.text.includes(bk) && (!m.creator || !d.creator || m.creator.toLowerCase() === String(d.creator).toLowerCase());
    let waiting = brandLast ? mail.filter((m) => m.side === 'brand' && (!LO || after(m.ts || m.at, LO)) && mine(m)).sort((a, b) => a.at.localeCompare(b.at)) : [];
    // Their emails since our reply were only updates (nothing asked of us), and nothing newer came in: the ball is
    // still with them, so the card follows the deal's stage instead of saying "we haven't replied"
    if (brandLast && waiting.length && waiting.every((m) => m.noReply) && !(Date.parse(LB) - Date.parse(waiting[waiting.length - 1].ts || waiting[waiting.length - 1].at) > 3 * 6e4)) { brandLast = false; d = { ...d, lastOur: LB }; }
    waiting = waiting.filter((m) => !m.noReply);
    // Their latest email may not be in the log yet: the deal's last-reply date still counts as a chase
    if (brandLast && (!waiting.length || after(LB, waiting[waiting.length - 1].ts || waiting[waiting.length - 1].at))) waiting.push({ at: lb, ts: LB, ev: 'brand reply' });
    const firstAt = waiting[0]?.at || lb;
    // A brand email unanswered for 2+ days is late (or sooner if they've already chased us)
    const unanswered = brandLast ? daysBetween(firstAt, today) : 0;
    const idle = who !== 'Brand' && v?.edited ? daysBetween(String(v.edited).slice(0, 10), today) : 0;
    const lastMail = touched(d.brand, d.creator);
    const inTouch = lastMail && daysBetween(lastMail, today) <= LATE_DAYS;
    const lateWhy = (unanswered >= 2 || waiting.length > 1) && unanswered > 0 ? `brand waiting ${unanswered}d${waiting.length > 1 ? `, chased ${waiting.length - 1}×` : ''}` : !inTouch && idle > LATE_DAYS && step < 5 && !/^Invoiced/.test(doing) ? `nothing moved for ${idle}d` : '';
    const st = storyOf(d, v, n, today, waiting);
    rows.push({ brand: d.brand, creator: d.creator || '?', stage: d.stage, url: d.url, video: v?.url || null, step, steps: STEPS, doing, who, post, say: st.say + (d.channel === 'WhatsApp' ? ' Brand handled on WhatsApp.' : ''), pending: st.pending || '', on: st.on, days: st.days, late: !!lateWhy, late_why: lateWhy, post_passed: !!(post && post < today && step < 5), next: d.nextAction || '', rate: d.finalRate || null });
  }
  // Sponsor cards being worked on with no deal row in Notion: still active work, so they show too (flagged)
  for (const v of videos) {
    const n = num(v);
    const brandCard = v.sponsor || /\s×\s/.test(v.title || '');
    if (!brandCard || used.has(v.url) || !(n >= 1 && n <= 11)) continue;
    // Old cards nobody touched for weeks are leftovers, not active work
    const recent = v.edited && Date.now() - Date.parse(v.edited) < 21 * 864e5;
    if (!recent) continue;
    const c = cardStep(n, v);
    const post = v.post_date ? String(v.post_date).slice(0, 10) : null;
    const lastMail = touched(v.title, v.creator);
    const idleCard = lastMail && daysBetween(lastMail, today) <= LATE_DAYS ? 0 : c.who !== 'Brand' && v.edited ? daysBetween(String(v.edited).slice(0, 10), today) : 0;
    const st = storyOf(null, v, n, today);
    rows.push({ brand: String(v.title || 'Untitled').replace(/\s*[×x]\s*\w+\s*$/i, ''), creator: v.creator || '?', stage: null, url: v.url, video: v.url, step: c.step, steps: STEPS, ...c, post, say: st.say + (st.on === 'Brand' ? ' No deal in Notion, so nobody follows up.' : ''), on: st.on, days: st.days, late: idleCard > LATE_DAYS, late_why: idleCard > LATE_DAYS ? `nothing moved for ${idleCard}d` : '', post_passed: !!(post && post < today && c.step < 5), next: 'No deal in Notion for this card yet', rate: null, noDeal: true });
  }
  return rows.sort((a, b) => (b.late - a.late) || (b.post_passed - a.post_passed) || String(a.post || '9999').localeCompare(String(b.post || '9999')));
}

// ---- Invoices, checked against Active brands ----
// "Invoice not raised" only holds when the brand's deal agrees: a deal already marked Invoiced moves the row to waiting,
// a posted-today video waits a day before anyone is reminded, and videos about to post show as "coming up" so the
// creator can be told ahead, instead of a reminder arriving out of nowhere.
export function invoicePlan(chase, active, deals, today) {
  if (!chase || !Array.isArray(chase.needs_invoice)) return chase;
  const key = (s) => brandKey(String(s || '').replace(/\s*[-–—|:(].*$/, '').replace(/\s*\d+\s*$/, ''));
  const dealFor = (x) => { const k = key(x.brand || x.video); return k.length >= 3 ? deals.find((d) => String(d.creator || '').toLowerCase() === String(x.creator || '').toLowerCase() && key(d.brand) && (k.includes(key(d.brand)) || key(d.brand).includes(k))) : null; };
  const raise = [], wait = [...(chase.awaiting_payment || [])], noDeal = [];
  for (const x of chase.needs_invoice) {
    const d = dealFor(x);
    // No brand deal behind it (the sponsor card was posted but the deal never came through our emails, e.g. Whacka × Brad):
    // nobody here can invoice it, so it doesn't count as "needs you" and is listed apart instead
    if (!d) { noDeal.push(x); continue; }
    if (d && (d.stage === 'Invoiced' || d.stage === 'Paid')) { wait.push({ ...x, invoiced: d.invoiceSent || null, days: x.days, by_deal: d.stage }); continue; }
    raise.push({ ...x, deal_stage: d?.stage || null, deal_url: d?.url || null, brand_email: d?.brandEmail || null, remind_ok: (x.days || 0) >= 1 });
  }
  const inRaise = new Set(raise.map((x) => key(x.brand || x.video) + '|' + String(x.creator).toLowerCase()));
  const soon = addDays(today, 7);
  const coming = (active || []).filter((r) => !r.noDeal || r.video).filter((r) => (r.step === 4 || (r.step === 3 && r.post && r.post <= soon)) && !inRaise.has(key(r.brand) + '|' + String(r.creator).toLowerCase()))
    .map((r) => ({ creator: r.creator, brand: r.brand, amount: r.rate || null, post: r.post, doing: r.doing, url: r.video || r.url }))
    .sort((a, b) => String(a.post || '9999').localeCompare(String(b.post || '9999')));
  const sum = (xs) => xs.reduce((n, x) => n + (Number(x.amount) || 0), 0);
  return { ...chase, needs_invoice: raise, awaiting_payment: wait, coming_up: coming, no_deal: noDeal, totals: { ...(chase.totals || {}), needs_invoice_usd: sum(raise), awaiting_usd: sum(wait) } };
}

// ---- Data checks: records that disagree with each other ----
// Each one is a mistake the PM could act on (wrong signature, wrong thread, wrong inbox on Cc), caught the day it
// appears instead of after an email goes out. Read-only: fixing is done in Notion.
const CREATOR_DOMAINS = Object.fromEntries(String(CREATOR_DOMAINS_STR)
  .split(',').map((p) => p.split(':').map((x) => x.trim())).filter(([d, c]) => d && c).map(([d, c]) => [d.toLowerCase(), c]));
export function dataHealth(deals, videos, contacts, boards = []) {
  const out = [];
  const lc = (s) => String(s || '').toLowerCase();
  const live = deals.filter((d) => !['Paid', 'Lost'].includes(d.stage));
  const vById = Object.fromEntries(videos.map((v) => [pid(v.url), v]));
  const names = [...new Set([...boards.map((b) => b.creator), ...Object.values(CREATOR_DOMAINS)])].filter(Boolean);
  const add = (d, why, fix) => out.push({ brand: d.brand, creator: d.creator || '?', stage: d.stage, why, fix, url: d.url });
  // one thread, several deals
  const byThread = {};
  for (const d of live) if (d.threadId) (byThread[d.threadId] ||= []).push(d);
  for (const d of live) {
    if (!d.creator) { add(d, 'No creator on the deal', 'Set Creator, or the PM signs emails as nobody'); continue; }
    // Invoiced with nothing to show for it: no invoice date, number, Stripe invoice or file (Topview × Chris, Nov 4)
    if (d.stage === 'Invoiced' && !d.invoiceSent && !d.stripeInvoices && !d.hasInvoiceFile && !d.invoiceNumber) add(d, 'Marked Invoiced but no invoice was ever recorded', 'Check the thread: if no invoice went out, set the stage to Posted and the PM raises it');
    // the video card sits on another creator's board
    const v = d.linkedVideo ? vById[pid(d.linkedVideo)] : null;
    if (v && v.creator && lc(v.creator) !== lc(d.creator)) add(d, `Linked video is on ${v.creator}'s board`, 'Fix Creator on the deal or the Linked Video');
    // the thread is named after another creator ("(valeridoesai)X(tripo)")
    const subj = lc(d.threadSubject);
    const named = names.filter((c) => new RegExp(`(^|[^a-z])${lc(c)}`).test(subj));
    if (named.length === 1 && lc(named[0]) !== lc(d.creator)) add(d, `Thread subject names ${named[0]}`, 'This thread probably belongs to another deal: check Thread ID');
    // another creator's inbox on the Cc
    const others = [...new Set((String(d.threadCc || '').match(/@([\w.-]+)/g) || []).map((a) => CREATOR_DOMAINS[a.slice(1).toLowerCase()]).filter((c) => c && lc(c) !== lc(d.creator)))];
    if (others.length) add(d, `${others.join(' and ')}'s inbox is on the Cc`, 'Remove it from Thread CC so emails stop copying them');
    // the brand contact on file works with other creators only
    const k = String(d.brandEmail || '').toLowerCase().match(/[\w.+-]+@[\w.-]+\.\w+/)?.[0];
    const c = k && contacts?.get?.(k);
    if (c && c.creators.length && !c.creators.some((x) => lc(x) === lc(d.creator))) add(d, `${k} is on file for ${c.creators.join(', ')} only`, 'Add this creator to the contact in Brand Contacts, or fix the deal');
    if (!d.brandEmail && d.channel !== 'WhatsApp' && !['Inbound', 'Negotiating'].includes(d.stage)) add(d, 'No brand email', 'Add Brand Email so follow-ups and invoices can go out');
    if ((byThread[d.threadId] || []).length > 1) add(d, `Thread shared with ${byThread[d.threadId].filter((x) => x !== d).map((x) => `${x.brand} × ${x.creator || '?'}`).join(', ')}`, 'Only one deal should own a thread');
  }
  return out;
}

// Sponsor cards with the brand (script or video for approval) but no deal row: nobody follows up on these, because
// follow-ups run from the deal (brand email, thread). One row each so someone adds the deal.
function noDealWaiting(active) {
  return (active || []).filter((r) => r.noDeal && /brand/i.test(r.who || '')).map((r) => ({ brand: r.brand, creator: r.creator, stage: r.doing, why: `${r.doing}, but there is no deal in Notion, so nobody follows up with the brand`, fix: 'Add the deal (brand email + thread) or tell the PM in chat who the contact is', url: r.url }));
}
