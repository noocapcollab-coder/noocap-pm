// Trial reel winners (Harsh, Dec 28): which trial reel is popping and should be pushed to the main feed.
// Instagram only lets a trial be shared with followers inside its own app ("Share to everyone") and Zernio can't see
// when that happened, so HQ finds the winner, tells Harsh once in #pm-alerts, and he clicks Pushed after sharing it.
// Rules Harsh approved on Dec 28: a trial wins when it passes its creator's number within 72 hours, once it is 24 hours
// old (10,000+ views: straight away), and only the best hook of each video counts.
import crypto from 'node:crypto';
import { captionKey } from './trials.js';

export const WINNERS_DS = '444508e9-9dda-8156-bf46-000b86908cd5';
const HOUR = 36e5;
export const MIN_AGE_H = 24, WINDOW_H = 72, INSTANT_VIEWS = 10000;
// Zernio refreshes numbers a few times a day, so a reel that passed at hour 70 can show up a little after 72
export const LATE_GRACE_H = 12;
// The numbers approved on Dec 28. From Feb 1 they are worked out again on the 1st of every month.
export const APPROVED = { duncanrogoff: 2000, 'lindsay.ai': 1500, valeridoesai: 3600, 'davidiya.co': 4000 };
const FLOOR = { 'lindsay.ai': 1500 };
const DEFAULT_FLOOR = 2000, FIRST_RECALC = '2027-02-01', MIN_SAMPLE = 10, LOOKBACK_D = 90, MULTIPLE = 3;

const ageH = (at, now) => (now - Date.parse(at)) / HOUR;
export function median(xs = []) {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return 0;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const postedOf = (c) => (c.batchList || []).flatMap((b) => b.reels).filter((r) => !r.upcoming && !r.pending && r.at);
// Views of the trials that had their 72 hours by a given moment, from the 90 days before it
const matureViews = (c, by) => postedOf(c).filter((r) => { const h = ageH(r.at, by); return h >= WINDOW_H && h <= LOOKBACK_D * 24; }).map((r) => r.views);
const monthStart = (now) => Date.parse(new Date(now + 5.5 * HOUR).toISOString().slice(0, 7) + '-01T00:00:00+05:30');

export function usualViews(c, now = Date.now()) { return Math.round(median(matureViews(c, now))); }

// The views a trial of this creator needs. Same number all month, so the bar never moves while a reel is being tested.
export function pushAt(c, now = Date.now()) {
  const u = String(c.username || '').toLowerCase();
  const floor = FLOOR[u] || DEFAULT_FLOOR;
  if (APPROVED[u] && now < Date.parse(FIRST_RECALC + 'T00:00:00+05:30')) return APPROVED[u];
  const sample = matureViews(c, monthStart(now));
  if (sample.length < MIN_SAMPLE) return APPROVED[u] || floor;
  return Math.max(floor, Math.round((MULTIPLE * median(sample)) / 100) * 100);
}

// One id per video (creator + caption), so its hooks share one winner
export const videoKey = (accountId, b) => crypto.createHash('sha1').update(`${accountId}|${captionKey(b.reels?.[0]?.caption) || b.title}`).digest('hex').slice(0, 20);

// Pure. Sorts every tested video into: winners (push), testing (still inside its 72 hours), past (passed, but older).
export function judge(data, now = Date.now()) {
  const winners = [], testing = [], past = [], kpis = [];
  for (const c of data.creators || []) {
    const reels = postedOf(c);
    const allPosted = (c.batchList || []).flatMap((b) => b.reels).filter((r) => !r.upcoming && r.at);
    if (!allPosted.length) continue;
    const need = pushAt(c, now), usual = usualViews(c, now);
    let done = 0, won = 0;
    for (const b of c.batchList || []) {
      const live = b.reels.filter((r) => !r.upcoming && r.at);
      if (!live.length) continue;
      const best = live.slice().sort((a, z) => z.views - a.views)[0];
      const age = ageH(best.at, now), newest = Math.min(...live.map((r) => ageH(r.at, now)));
      const passed = !best.pending && best.views >= need;
      if (newest >= WINDOW_H) { done++; if (passed) won++; }
      const row = {
        key: videoKey(c.accountId, b), reelId: best.id, url: best.url, title: b.name || b.title, creator: c.name, username: c.username, accountId: c.accountId,
        views: best.views, saves: best.saves, shares: best.shares, comments: best.comments, postedAt: best.at, ageH: Math.round(age), hooks: live.length, version: best.version || '',
        need, usual, times: usual ? Math.round((best.views / usual) * 10) / 10 : null,
      };
      if (passed && age <= WINDOW_H + LATE_GRACE_H && (age >= MIN_AGE_H || best.views >= INSTANT_VIEWS)) winners.push(row);
      else if (passed && age > WINDOW_H + LATE_GRACE_H) past.push(row);
      else if (newest < WINDOW_H) testing.push({ ...row, hoursLeft: Math.max(1, Math.round(WINDOW_H - newest)), waiting: passed });
    }
    kpis.push({ accountId: c.accountId, creator: c.name, trials7d: allPosted.filter((r) => ageH(r.at, now) < 168).length, usual, need, won, done });
  }
  winners.sort((a, z) => z.times - a.times); past.sort((a, z) => String(z.postedAt).localeCompare(String(a.postedAt))); testing.sort((a, z) => z.views / z.need - a.views / a.need);
  return { winners, testing, past, kpis };
}

// ---------- the saved list (Notion: TRIAL REEL WINNERS) ----------
const text = (s) => ({ rich_text: s ? [{ type: 'text', text: { content: String(s).slice(0, 1900) } }] : [] });
const date = (iso) => ({ date: iso ? { start: iso } : null });

async function savedRows() {
  const { queryAll, plain } = await import('./notion.js');
  const rows = await queryAll(WINNERS_DS, undefined, { useCache: false });
  return rows.map((p) => {
    const g = (n) => plain(p.properties?.[n]);
    const d = (n) => p.properties?.[n]?.date?.start || null;
    return { id: p.id, title: g('Video') || '', status: g('Status') || 'Push now', creator: g('Creator') || '', url: p.properties?.Reel?.url || '', viewsFound: p.properties?.['Views Found']?.number ?? null, viewsAtPush: p.properties?.['Views At Push']?.number ?? null, pushedAt: d('Pushed At'), postedAt: d('Posted At'), alerted: !!p.properties?.Alerted?.checkbox, reelId: g('Reel ID') || '', key: g('Video Key') || '' };
  });
}
const reelProps = (w) => ({
  Video: { title: [{ type: 'text', text: { content: String(w.title || 'Trial reel').slice(0, 200) } }] }, Creator: text(w.creator), Reel: { url: w.url || null },
  'Views Found': { number: w.views }, 'Push At': { number: w.need }, 'Usual Views': { number: w.usual }, 'Posted At': date(w.postedAt), 'Reel ID': text(w.reelId), 'Video Key': text(w.key),
});
async function createRow(w, extra = {}) {
  const { notion } = await import('./notion.js');
  return notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: WINNERS_DS }, properties: { ...reelProps(w), Status: { select: { name: 'Push now' } }, 'Found At': date(new Date().toISOString()), Alerted: { checkbox: false }, ...extra } });
}

const allReels = (data) => (data.creators || []).flatMap((c) => (c.batchList || []).flatMap((b) => b.reels));

// Pure. What the page shows: the live numbers joined with what was already pushed or skipped.
export function board(data, rows = [], now = Date.now()) {
  const j = judge(data, now);
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const views = new Map(allReels(data).map((r) => [r.id, r.views]));
  const live = new Map([...j.winners, ...j.past, ...j.testing].map((w) => [w.key, w]));
  const push = [], pushed = [], skipped = [];
  for (const r of rows) {
    const w = live.get(r.key);
    if (r.status === 'Push now') push.push({ ...(w || { key: r.key, title: r.title, creator: r.creator, url: r.url, views: r.viewsFound, postedAt: r.postedAt }) });
    else if (r.status === 'Pushed') {
      const nowViews = views.get(r.reelId) ?? null;
      pushed.push({ key: r.key, title: r.title, creator: r.creator, url: r.url, pushedAt: r.pushedAt, atPush: r.viewsAtPush, now: nowViews, gained: nowViews == null || r.viewsAtPush == null ? null : Math.max(0, nowViews - r.viewsAtPush), accountId: w?.accountId || '' });
    } else skipped.push({ key: r.key, title: r.title, creator: r.creator, url: r.url, accountId: w?.accountId || '' });
  }
  // found since the last hourly check: shown straight away, the alert follows
  for (const w of j.winners) if (!byKey.has(w.key)) push.push(w);
  push.sort((a, z) => (z.times || 0) - (a.times || 0));
  pushed.sort((a, z) => String(z.pushedAt).localeCompare(String(a.pushedAt)));
  return { push, testing: j.testing.filter((t) => !byKey.has(t.key)), past: j.past.filter((p) => !byKey.has(p.key)), pushed, skipped, kpis: j.kpis };
}

export async function winnersBoard(data) { return board(data, await savedRows()); }

const num = (n) => Number(n || 0).toLocaleString('en-US');
export function alertText(w) {
  return [
    `🏆 @Harsh **Push this trial reel to the main feed: ${w.creator}**`,
    `“${w.title}”${w.version ? ` · hook ${w.version}` : ''}`,
    `• ${num(w.views)} views in ${w.ageH} hours${w.times ? `, ${w.times}x ${w.creator}'s usual` : ''} (needs ${num(w.need)})`,
    `• ${num(w.saves)} saves, ${num(w.shares)} shares`,
    w.url,
    'In the Instagram app: open the reel → View insights → Share to everyone. Then click Pushed in HQ → Trial reels.',
  ].filter(Boolean).join('\n');
}

// Pure. What the hourly check has to do: new winners to save, waiting ones whose best hook changed, alerts still owed.
export function plan(winners, rows = []) {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const create = winners.filter((w) => !byKey.has(w.key));
  const update = [], alert = [];
  for (const w of winners) {
    const r = byKey.get(w.key);
    if (!r || r.status !== 'Push now') continue;
    if (!r.alerted) alert.push({ row: r, w });
    else if (r.reelId !== w.reelId) update.push({ row: r, w });
  }
  return { create, update, alert };
}

// Every hour (Vercel cron → /api/trials?cron=1)
export async function checkWinners({ data, dry = false } = {}) {
  const { notion } = await import('./notion.js');
  const { winners } = judge(data);
  const p = plan(winners, await savedRows());
  if (dry) return { dry: true, winners: winners.map((w) => `${w.creator}: ${w.title} (${w.views})`), create: p.create.length, alert: p.alert.length, update: p.update.length };
  const owed = [...p.alert.map(({ row, w }) => ({ id: row.id, w }))];
  // saved first, alerted second: a failed alert is tried again next hour, a sent one never repeats
  for (const w of p.create) owed.push({ id: (await createRow(w)).id, w });
  for (const { row, w } of p.update) await notion('PATCH', `/pages/${row.id}`, { properties: reelProps(w) });
  const { discord } = await import('./briefs.js');
  let sent = 0;
  for (const { id, w } of owed) {
    if (!(await discord(alertText(w), 'pm', { now: true, tag: true }))) continue;
    await notion('PATCH', `/pages/${id}`, { properties: { Alerted: { checkbox: true } } });
    sent++;
  }
  return { winners: winners.length, saved: p.create.length, alerted: sent, owed: owed.length - sent, updated: p.update.length };
}

// Pushed / Skipped / back to Push now, from the buttons on the page
// A video already on the saved list is saved in one Notion write, with the views the page was showing: reading every
// trial from Zernio first made the click take many seconds with nothing happening on screen (Harsh, Dec 29).
export async function setWinner({ key, status, views = null, load }) {
  if (!['Pushed', 'Skipped', 'Push now'].includes(status)) throw new Error('Status must be Pushed, Skipped or Push now');
  const { notion } = await import('./notion.js');
  const row = (await savedRows()).find((r) => r.key === key) || null;
  let id = row?.id, seen = Number.isFinite(views) && views > 0 ? views : row?.viewsFound ?? null;
  if (!row) {
    const j = judge(await load());
    const w = [...j.winners, ...j.past, ...j.testing].find((x) => x.key === key);
    if (!w) throw new Error('That video is not on the list any more. Refresh the page');
    id = (await createRow(w, { Alerted: { checkbox: true } })).id;
    seen = w.views;
  }
  const pushed = status === 'Pushed', at = pushed ? new Date().toISOString() : null;
  await notion('PATCH', `/pages/${id}`, { properties: { Status: { select: { name: status } }, 'Views At Push': { number: pushed ? seen : null }, 'Pushed At': date(at), Alerted: { checkbox: true } } });
  return { ok: true, status, pushedAt: at, atPush: pushed ? seen : null };
}
