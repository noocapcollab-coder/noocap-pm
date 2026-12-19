// GET  /api/outliers -> outlier picks straight from the OUTLIER INBOX in Notion (HQ's own Notion key), plus the Worker's totals
// POST /api/outliers { id, status: 'Approved' | 'Rejected' | 'New' } -> sets that pick's Status in Notion
// Harsh, Dec 19: approve outliers on the HQ board instead of in Notion. Reading Notion here (one query, cached) replaces
// the Worker's /stats doing many Notion reads on every page view, which hit Notion's rate limit (429) on the live page.
import { checkAuth } from '../lib/auth.js';
import { notion, plain } from '../lib/notion.js';

export const config = { maxDuration: 120 };

const INBOX_DS = process.env.OUTLIER_INBOX_DS || '439508e9-9dda-8127-a32d-000b6bc9785d';
const INBOX_URL = 'https://www.notion.so/439508e99dda8120aabecc03e18d2f19';
const STATUSES = ['New', 'Approved', 'Rejected', 'Used'];
const cache = { inbox: null, inboxAt: 0, stats: null, statsAt: 0 };
const INBOX_MS = 60 * 1000, STATS_MS = 10 * 60 * 1000;

// The inbox is written by the outlier Worker; find its columns by type + name so a renamed column doesn't break the board.
function findProp(props, types, re) {
  return Object.entries(props || {}).find(([n, p]) => types.includes(p.type) && re.test(n)) || null;
}
function rowOf(page) {
  const P = page.properties || {};
  const get = (types, re) => { const f = findProp(P, types, re); return f ? f[1] : null; };
  const title = Object.values(P).find((p) => p.type === 'title');
  const status = get(['status', 'select'], /status/i);
  const clients = get(['multi_select'], /client|for|match/i) || get(['multi_select'], /./);
  const link = get(['url'], /reel|link|url|post|instagram/i) || Object.values(P).find((p) => p.type === 'url' && /instagram\.com/.test(p.url || '')) || null;
  const account = get(['rich_text', 'select'], /account|creator|user|handle/i);
  const views = get(['number'], /view|play/i);
  const score = get(['number', 'formula'], /score|outlier/i);
  const why = get(['rich_text'], /why|reason|note|fit/i);
  const found = get(['date'], /run|found|scraped/i);
  const posted = get(['date'], /post/i);
  const likes = get(['number'], /like/i), comments = get(['number'], /comment/i), shares = get(['number'], /share|send|repost/i);
  const thumb = get(['url'], /thumb|cover|image|photo/i);
  const sc = plain(score);
  return {
    id: page.id,
    notionUrl: page.url,
    title: plain(title) || 'Reel',
    link: plain(link),
    account: plain(account),
    clients: clients ? (clients.multi_select || []).map((o) => o.name) : [],
    views: plain(views),
    score: typeof sc === 'number' ? Math.round(sc * 10) / 10 : sc,
    why: plain(why),
    status: plain(status) || 'New',
    run: plain(found) || page.created_time,
    posted: plain(posted),
    likes: plain(likes), comments: plain(comments), shares: plain(shares),
    thumb: plain(thumb) || page.cover?.external?.url || page.cover?.file?.url || null,
  };
}

async function readInbox() {
  if (cache.inbox && Date.now() - cache.inboxAt < INBOX_MS) return cache.inbox;
  const res = await notion('POST', `/data_sources/${INBOX_DS}/query`, {
    page_size: 100, sorts: [{ timestamp: 'created_time', direction: 'descending' }],
  });
  const pages = (res.results || []).filter((p) => !p.in_trash && !p.archived);
  const columns = pages[0] ? Object.entries(pages[0].properties).map(([n, p]) => `${n} (${p.type})`) : [];
  cache.inbox = { rows: pages.map(rowOf), columns };
  cache.inboxAt = Date.now();
  return cache.inbox;
}

// Totals, per-client and per-account numbers and runs still come from the Worker; cached so page views don't hammer it.
async function readStats() {
  if (cache.stats && Date.now() - cache.statsAt < STATS_MS) return cache.stats;
  const base = process.env.OUTLIER_WORKER_URL, key = process.env.OUTLIER_STATS_KEY;
  if (!base || !key) return null;
  try {
    const r = await fetch(`${base}/stats?key=${encodeURIComponent(key)}`);
    if (!r.ok) return cache.stats;           // keep the last good numbers on a 429/5xx
    cache.stats = await r.json(); cache.statsAt = Date.now();
  } catch { /* keep last good */ }
  return cache.stats;
}

async function setStatus(id, status) {
  const page = await notion('GET', `/pages/${id}`);
  const f = findProp(page.properties, ['status', 'select'], /status/i);
  if (!f) throw new Error('The outlier inbox has no Status column');
  const [name, p] = f;
  await notion('PATCH', `/pages/${id}`, { properties: { [name]: p.type === 'status' ? { status: { name: status } } : { select: { name: status } } } });
  if (cache.inbox) { const row = cache.inbox.rows.find((r) => r.id === page.id); if (row) row.status = status; }
}

// The collector (Mac) sends per-reel numbers the Worker doesn't keep: comments, likes, shares, posted date, thumbnail.
// It proves itself with the Worker's ingest key, which the Worker checks (GET /config?key=), so HQ holds no extra secret.
const EXTRA_COLS = { Likes: ['number', /like/i], Comments: ['number', /comment/i], Shares: ['number', /share|send|repost/i], Posted: ['date', /post/i], Thumbnail: ['url', /thumb|cover|image|photo/i] };
async function keyIsGood(key) {
  const base = process.env.OUTLIER_WORKER_URL;
  if (!base || !key) return false;
  const r = await fetch(`${base}/config?key=${encodeURIComponent(key)}`).catch(() => null);
  return !!(r && r.ok);
}
async function saveReelNumbers(items) {
  const byCode = new Map(items.filter((i) => i && i.code).map((i) => [String(i.code), i]));
  const ds = await notion('GET', `/data_sources/${INBOX_DS}`);
  const have = ds.properties || {};
  const names = {}, add = {};
  for (const [want, [type, re]] of Object.entries(EXTRA_COLS)) {
    const f = Object.entries(have).find(([n, p]) => p.type === type && re.test(n) && !(type === 'url' && /reel|link/i.test(n)));
    if (f) names[want] = f[0]; else { names[want] = want; add[want] = { [type]: type === 'number' ? { format: 'number_with_commas' } : {} }; }
  }
  if (Object.keys(add).length) await notion('PATCH', `/data_sources/${INBOX_DS}`, { properties: add });
  cache.inboxAt = 0;
  const pages = (await notion('POST', `/data_sources/${INBOX_DS}/query`, { page_size: 100, sorts: [{ timestamp: 'created_time', direction: 'descending' }] })).results || [];
  let updated = 0;
  for (const page of pages) {
    const urls = Object.values(page.properties || {}).filter((p) => p.type === 'url' && p.url).map((p) => p.url).join(' ');
    const code = (urls.match(/instagram\.com\/(?:[^/]+\/)?(?:reel|reels|p)\/([A-Za-z0-9_-]+)/) || [])[1];
    const it = code && byCode.get(code);
    if (!it) continue;
    const props = {};
    for (const k of ['likes', 'comments', 'shares']) if (typeof it[k] === 'number') props[names[k[0].toUpperCase() + k.slice(1)]] = { number: it[k] };
    if (it.posted_at) props[names.Posted] = { date: { start: it.posted_at } };
    if (it.thumb) props[names.Thumbnail] = { url: String(it.thumb).slice(0, 1900) };
    if (Object.keys(props).length) { await notion('PATCH', `/pages/${page.id}`, { properties: props }); updated++; }
  }
  return { updated, columnsAdded: Object.keys(add) };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'POST') {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (b.action === 'reels') {
      if (!(await keyIsGood(b.key))) return res.status(401).json({ error: 'Bad collector key' });
      try { return res.status(200).json({ ok: true, ...(await saveReelNumbers(Array.isArray(b.items) ? b.items : [])) }); }
      catch (e) { return res.status(502).json({ error: String(e.message || e).slice(0, 300) }); }
    }
    // The collector's --backfill asks which picks still lack numbers or a thumbnail, then revisits only those accounts.
    if (b.action === 'picks') {
      if (!(await keyIsGood(b.key))) return res.status(401).json({ error: 'Bad collector key' });
      try {
        cache.inboxAt = 0;
        const { rows } = await readInbox();
        const code = (u) => (String(u || '').match(/instagram\.com\/(?:[^/]+\/)?(?:reel|reels|p)\/([A-Za-z0-9_-]+)/) || [])[1] || null;
        const picks = rows.map((r) => ({ code: code(r.link), account: String(r.account || '').replace(/^@/, ''), missing: r.comments == null || !r.thumb }))
          .filter((r) => r.code && r.account && (b.all || r.missing));
        return res.status(200).json({ ok: true, picks });
      } catch (e) { return res.status(502).json({ error: String(e.message || e).slice(0, 300) }); }
    }
  }
  if (!checkAuth(req)) return res.status(401).json({ error: 'Wrong or missing password' });
  try {
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const id = String(body.id || '').replace(/-/g, '');
      if (!/^[0-9a-f]{32}$/i.test(id)) return res.status(400).json({ error: 'Missing or bad outlier id' });
      if (!STATUSES.includes(body.status)) return res.status(400).json({ error: 'Status must be Approved, Rejected or New' });
      await setStatus(id, body.status);
      return res.status(200).json({ ok: true, id, status: body.status });
    }
    if (req.method !== 'GET') return res.status(405).json({ error: 'GET or POST only' });
    const [inbox, stats] = await Promise.all([
      readInbox().catch((e) => ({ error: String(e.message || e).slice(0, 300) })),
      readStats(),
    ]);
    if (inbox.error && !stats) {
      const noAccess = /404|object_not_found|restricted/i.test(inbox.error);
      return res.status(502).json({ error: noAccess ? "HQ's Notion key can't see the Outlier Inbox yet. In Notion, open the inbox's ••• menu → Connections and add the HQ integration." : inbox.error });
    }
    return res.status(200).json({ ...(stats || {}), inboxUrl: INBOX_URL, inbox: inbox.rows || null, inboxColumns: inbox.columns || [], inboxError: inbox.error || null });
  } catch (e) { return res.status(502).json({ error: String(e.message || e).slice(0, 300) }); }
}
