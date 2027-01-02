// GET  /api/outliers -> outlier picks straight from the OUTLIER INBOX in Notion (HQ's own Notion key), plus the Worker's totals
// POST /api/outliers { id, status: 'Approved' | 'Rejected' | 'New' } -> sets that pick's Status in Notion
// POST /api/outliers { id, type } -> corrects its content type; { action: 'categorize' } -> sorts the picks that have none yet
// Harsh, Dec 19: approve outliers on the HQ board instead of in Notion. Reading Notion here (one query, cached) replaces
// the Worker's /stats doing many Notion reads on every page view, which hit Notion's rate limit (429) on the live page.
import { checkAuth } from '../lib/auth.js';
import { notion, plain } from '../lib/notion.js';
import { uploadToNotion } from '../lib/briefs.js';
import { categorize, pickCarousels, funnelFit, CONTENT_TYPES } from '../lib/outliertypes.js';
import { CREATORS } from '../lib/creatorfunnels.js';
import { boardOf, transcriptBlocks, titleFor, cleanTitle } from '../lib/reelintake.js';
import { readReel } from '../lib/reelwa.js';
import { cronAllowed } from '../lib/hook.js';

export const config = { maxDuration: 300 };

const INBOX_DS = process.env.OUTLIER_INBOX_DS || '439508e9-9dda-8127-a32d-000b6bc9785d';
const INBOX_URL = 'https://www.notion.so/439508e99dda8120aabecc03e18d2f19';
const STATUSES = ['New', 'Approved', 'Rejected', 'Used'];
const cache = { inbox: null, inboxAt: 0, stats: null, statsAt: 0 };
const INBOX_MS = 60 * 1000, STATS_MS = 10 * 60 * 1000;

// The inbox is written by the outlier Worker; find its columns by type + name so a renamed column doesn't break the board.
function findProp(props, types, re) {
  return Object.entries(props || {}).find(([n, p]) => types.includes(p.type) && re.test(n)) || null;
}
const TYPE_RE = /^content type$/i, ANGLE_RE = /^content angle$/i, FORMAT_RE = /^format$/i;
// The copy kept in Notion. Its link is only good for an hour, but every inbox read brings a fresh one.
const IMAGE_COL = 'Image copy';
// Funnel notes hold one line per creator ("Duncan MOF: the video he'd make"); NO_FIT marks a pick checked that suits nobody.
const FUNNEL_NOTES_RE = /^funnel notes$/i, FUNNEL_RE = /^funnel$/i, NO_FIT = 'No creator fit';
function readFunnel(text) {
  if (text == null) return null;
  return String(text).split('\n').map((l) => l.match(/^(\w+) (TOF|MOF|BOF): (.*)$/)).filter(Boolean).map(([, creator, stage, how]) => ({ creator, stage, how }));
}
const keptImage = (P) => { const f = P[IMAGE_COL]?.files?.[0]; return f ? f.file?.url || f.external?.url || null : null; };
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
    type: plain(get(['select'], TYPE_RE)) || null,
    format: plain(get(['select'], FORMAT_RE)) || 'Reel',
    angle: plain(get(['rich_text'], ANGLE_RE)) || '',
    funnel: readFunnel(plain(get(['rich_text'], FUNNEL_NOTES_RE))),
    onBoards: readBoards(plain(P[BOARDS_COL])),
    thumb: keptImage(P) || plain(thumb) || page.cover?.external?.url || page.cover?.file?.url || null,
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

// Approved picks: the outlier Worker puts the card on the client's REELS board ("From the outlier scraper", link only).
// HQ finds that card and adds the transcript and a title (Harsh, Dec 27: "it's not transcribing"), so the card is ready
// for scripting the same as one from Pratham's reel intake. HQ makes no cards of its own: the Worker already does, and
// two routes would double them. Done cards are kept on the inbox row ("On boards"), so each is transcribed once.
// Runs every 10 minutes (Vercel cron), at most two reels a run (reading a transcript can take two minutes).
const BOARDS_COL = 'On boards';
const LOOK_DAYS = 14;
const pf = (props, test) => Object.entries(props || {}).find(([n, p]) => test(n.trim(), p)) || null;
async function workerCard(ds, code, seen) {
  const since = new Date(Date.now() - LOOK_DAYS * 864e5).toISOString();
  const r = await notion('POST', `/data_sources/${ds}/query`, { page_size: 100, filter: { timestamp: 'last_edited_time', last_edited_time: { on_or_after: since } }, sorts: [{ timestamp: 'last_edited_time', direction: 'descending' }] });
  for (const pg of r.results || []) {
    if (pg.in_trash || pg.archived) continue;
    if (!seen.has(pg.id)) seen.set(pg.id, notion('GET', `/blocks/${pg.id}/children?page_size=12`).then((k) => k.results || []).catch(() => []));
    const blocks = await seen.get(pg.id);
    const text = blocks.map((bl) => (bl[bl.type]?.rich_text || []).map((t) => t.plain_text ?? t.text?.content ?? '').join('') + ' ' + (bl[bl.type]?.rich_text || []).map((t) => t.href || t.text?.link?.url || '').join(' ')).join('\n');
    if (text.includes(code) && /from the outlier scraper/i.test(text)) return { page: pg, blocks, done: blocks.some((bl) => bl.type === 'heading_2' && /transcript/i.test((bl.heading_2.rich_text || []).map((t) => t.plain_text ?? t.text?.content ?? '').join(''))) };
  }
  return null;
}
async function fillCard(card, row, kind, read) {
  const r = kind === 'reel' ? await read(row.link) : { caption: null, transcript: null };
  if (kind === 'reel') await notion('PATCH', `/blocks/${card.page.id}/children`, { children: transcriptBlocks({ transcript: r.transcript, kind }) });
  const P = card.page.properties || {}, props = {};
  const title = pf(P, (n, p) => p.type === 'title');
  if (title && !plain(title[1])) props[title[0]] = { title: [{ type: 'text', text: { content: (await titleFor({ transcript: r.transcript, caption: r.caption || row.title })) || cleanTitle(row.title) || 'REFERENCE REEL' } }] };
  const ref = pf(P, (n, p) => /^ref(erence)?( ?video)?$/i.test(n) && ['url', 'rich_text'].includes(p.type));
  if (ref && !plain(ref[1])) props[ref[0]] = ref[1].type === 'url' ? { url: row.link } : { rich_text: [{ type: 'text', text: { content: row.link, link: { url: row.link } } }] };
  // Already on the calendar and still an idea: it moves to "3- Transcript", where the script routines pick it up, the
  // same as a reel from the WhatsApp intake. An undated card is only an idea, so its status stays.
  const date = pf(P, (n, p) => /^post ?date$/i.test(n) && p.type === 'date'), st = pf(P, (n, p) => /^status$/i.test(n) && ['status', 'select'].includes(p.type));
  if (r.transcript && date?.[1].date?.start && /^1-/.test(st?.[1][st[1].type]?.name || '')) props[st[0]] = { [st[1].type]: { name: '3- Transcript' } };
  if (Object.keys(props).length) await notion('PATCH', `/pages/${card.page.id}`, { properties: props }).catch((e) => console.error('outlier card props', e.message));
  return { transcript: kind === 'reel' ? !!r.transcript : null };
}
async function recordBoard(id, page, creator, url) {
  const done = String(plain(page.properties?.[BOARDS_COL]) || '');
  if (!page.properties?.[BOARDS_COL]) await notion('PATCH', `/data_sources/${INBOX_DS}`, { properties: { [BOARDS_COL]: { rich_text: {} } } }).catch(() => {});
  const text = [done, `${creator}: ${url}`].filter(Boolean).join('\n').slice(0, 1900);
  await notion('PATCH', `/pages/${id}`, { properties: { [BOARDS_COL]: { rich_text: [{ type: 'text', text: { content: text } }] } } });
  if (page.properties) page.properties[BOARDS_COL] = { type: 'rich_text', rich_text: [{ plain_text: text }] };
}
// The boards the Worker sends a pick to: its "For" clients (funnel tags only if it has none).
export function boardTargets(row) {
  const c = [...new Set(row.clients || [])].filter((x) => boardOf(x));
  return c.length ? c : [...new Set((row.funnel || []).map((f) => f.creator))].filter((x) => boardOf(x));
}
export async function transcribeApproved({ read = readReel, budgetMs = 200000, maxReads = 2 } = {}) {
  const t0 = Date.now();
  cache.inboxAt = 0;
  const { rows } = await readInbox();
  const todo = rows.filter((r) => (r.status === 'Approved' || r.status === 'Used') && r.link && codeOf(r.link))
    .map((r) => ({ r, left: boardTargets(r).filter((c) => !(r.onBoards || []).some((b) => b.creator === c)) }))
    .filter((x) => x.left.length);
  const seen = new Map(), out = { filled: [], waiting: [], left: 0 };
  let reads = 0;
  for (const { r, left } of todo) {
    for (const creator of left) {
      if (Date.now() - t0 > budgetMs || reads >= maxReads) { out.left++; continue; }
      const card = await workerCard(boardOf(creator), codeOf(r.link), seen).catch((e) => { console.error('outlier card find', e.message); return null; });
      if (!card) { out.waiting.push({ title: r.title, creator }); continue; }
      const kind = r.format === 'Carousel' ? 'carousel' : 'reel';
      let res = { transcript: null, already: true };
      if (!card.done) { reads += kind === 'reel' ? 1 : 0; res = await fillCard(card, r, kind, read); }
      const page = await notion('GET', `/pages/${r.id}`);
      await recordBoard(r.id, page, creator, card.page.url);
      out.filled.push({ title: r.title, creator, url: card.page.url, ...res });
    }
  }
  return out;
}

function readBoards(text) {
  return String(text || '').split('\n').map((l) => l.match(/^(\w+): (\S+)$/)).filter(Boolean).map(([, creator, url]) => ({ creator, url }));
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
  // The numbers are saved by now, so a failed AI call must not fail the whole update; the board sorts the rest when opened
  const typed = await sortPicks(pages.map(rowOf), byCode).catch((e) => ({ categorizeError: String(e.message || e).slice(0, 200) }));
  return { updated, columnsAdded: Object.keys(add), ...typed, ...(await tagFunnelsSafely(byCode, 35000)) };
}

const codeOf = (u) => (String(u || '').match(/instagram\.com\/(?:[^/]+\/)?(?:reel|reels|p)\/([A-Za-z0-9_-]+)/) || [])[1] || null;
// Fills Content type and Content angle on picks that have none. A type that is already there (or that Harsh changed) stays.
async function sortPicks(rows, byCode = new Map()) {
  const todo = rows.filter((r) => !r.type).map((r) => ({ ...r, caption: byCode.get(codeOf(r.link))?.caption }));
  if (!todo.length) return { categorized: 0 };
  const have = (await notion('GET', `/data_sources/${INBOX_DS}`)).properties || {};
  const add = {};
  if (!Object.keys(have).some((n) => TYPE_RE.test(n))) add['Content type'] = { select: { options: Object.keys(CONTENT_TYPES).map((name) => ({ name })) } };
  if (!Object.keys(have).some((n) => ANGLE_RE.test(n))) add['Content angle'] = { rich_text: {} };
  const found = await categorize(todo);
  if (Object.keys(add).length) await notion('PATCH', `/data_sources/${INBOX_DS}`, { properties: add });
  const typeCol = Object.keys(have).find((n) => TYPE_RE.test(n)) || 'Content type';
  const angleCol = Object.keys(have).find((n) => ANGLE_RE.test(n)) || 'Content angle';
  for (const [id, x] of found) {
    await notion('PATCH', `/pages/${id}`, { properties: { [typeCol]: { select: { name: x.type } }, [angleCol]: { rich_text: [{ text: { content: x.angle } }] } } });
  }
  cache.inboxAt = 0;
  return { categorized: found.size };
}
// Adds AI carousels to the inbox as New picks. A carousel that is already there is left alone, so a re-run adds nothing twice.
async function addCarousels(items) {
  const known = new Set();
  let cursor;
  do {
    const r = await notion('POST', `/data_sources/${INBOX_DS}/query`, { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
    for (const p of r.results || []) { const c = codeOf(rowOf(p).link); if (c) known.add(c); }
    cursor = r.has_more ? r.next_cursor : null;
  } while (cursor);
  const fresh = items.filter((i) => i && /^[A-Za-z0-9_-]{5,40}$/.test(String(i.code || '')) && i.caption && !known.has(i.code)).slice(0, 25);
  if (!fresh.length) return { added: 0, checked: 0 };
  const picks = await pickCarousels(fresh);
  if (!picks.length) return { added: 0, checked: fresh.length };
  let cols = (await notion('GET', `/data_sources/${INBOX_DS}`)).properties || {};
  const need = {
    Format: [FORMAT_RE, { select: { options: [{ name: 'Reel' }, { name: 'Carousel' }] } }],
    'Content type': [TYPE_RE, { select: { options: Object.keys(CONTENT_TYPES).map((name) => ({ name })) } }],
    'Content angle': [ANGLE_RE, { rich_text: {} }],
    Likes: [/like/i, { number: {} }], Comments: [/comment/i, { number: {} }], Shares: [/share|send|repost/i, { number: {} }],
    Posted: [/post/i, { date: {} }], Thumbnail: [/thumb|cover|image|photo/i, { url: {} }],
  };
  const add = {};
  for (const [n, [re, def]] of Object.entries(need)) if (!findProp(cols, Object.keys(def), re)) add[n] = def;
  if (Object.keys(add).length) {
    await notion('PATCH', `/data_sources/${INBOX_DS}`, { properties: add });
    cols = { ...cols, ...Object.fromEntries(Object.entries(add).map(([n, d]) => [n, { type: Object.keys(d)[0] }])) };
  }
  let added = 0;
  for (const { item: i, title, why, type, angle } of picks) {
    const props = {};
    const put = (types, re, v) => {
      const f = v == null || v === '' ? null : findProp(cols, types, re);
      if (!f || props[f[0]]) return;
      const t = f[1].type;
      props[f[0]] = t === 'title' || t === 'rich_text' ? { [t]: [{ text: { content: String(v) } }] }
        : t === 'select' || t === 'status' ? { [t]: { name: String(v) } } : t === 'date' ? { date: { start: v } } : { [t]: v };
    };
    put(['title'], /./, title);
    put(['status', 'select'], /status/i, 'New');
    put(['url'], findProp(cols, ['url'], /reel|link|post|instagram/i) ? /reel|link|post|instagram/i : /url/i, `https://www.instagram.com/p/${i.code}/`);
    put(['rich_text', 'select'], /account|creator|user|handle/i, i.username);
    put(['number'], /score|outlier/i, typeof i.score === 'number' ? i.score : null);
    put(['rich_text'], /why|reason|note|fit/i, why);
    put(['date'], /run|found|scraped/i, new Date().toISOString());
    put(['date'], /post/i, i.posted_at);
    put(['number'], /like/i, i.likes); put(['number'], /comment/i, i.comments); put(['number'], /share|send|repost/i, i.shares);
    put(['url'], /thumb|cover|image|photo/i, i.thumb ? String(i.thumb).slice(0, 1900) : null);
    put(['select'], FORMAT_RE, 'Carousel');
    put(['select'], TYPE_RE, type);
    put(['rich_text'], ANGLE_RE, angle);
    await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: INBOX_DS }, properties: props });
    added++;
  }
  cache.inboxAt = 0;
  return { added, checked: fresh.length };
}
// Instagram's image links die after a few days, so keep a copy of each thumbnail in the inbox itself (Harsh, Dec 21).
// One bad image never stops the rest; whatever doesn't fit in the time left is picked up on the next run.
async function keepImages(ms = 50000) {
  const until = Date.now() + ms;
  const pages = (await notion('POST', `/data_sources/${INBOX_DS}/query`, { page_size: 100, sorts: [{ timestamp: 'created_time', direction: 'descending' }] })).results || [];
  const todo = pages.map((p) => ({ id: p.id, has: keptImage(p.properties || {}), url: plain((findProp(p.properties, ['url'], /thumb|cover|image|photo/i) || [])[1]) })).filter((x) => !x.has && x.url);
  if (!todo.length) return { imagesKept: 0 };
  const have = (await notion('GET', `/data_sources/${INBOX_DS}`)).properties || {};
  if (!have[IMAGE_COL]) await notion('PATCH', `/data_sources/${INBOX_DS}`, { properties: { [IMAGE_COL]: { files: {} } } });
  let kept = 0, failed = 0;
  const one = async ({ id, url }) => {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !/(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(u.hostname)) throw new Error('not an Instagram image');
    const img = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const type = String(img.headers.get('content-type') || '').split(';')[0];
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[type];
    if (!img.ok || !ext) throw new Error(`image ${img.status} ${type}`);
    const upId = await uploadToNotion({ data: Buffer.from(await img.arrayBuffer()).toString('base64'), mimeType: type, filename: `cover.${ext}` });
    if (!upId) throw new Error('Notion did not take the image');
    await notion('PATCH', `/pages/${id}`, { properties: { [IMAGE_COL]: { files: [{ type: 'file_upload', file_upload: { id: upId }, name: `cover.${ext}` }] } } });
  };
  const queue = [...todo];
  await Promise.all([1, 2, 3].map(async () => {
    while (queue.length && Date.now() < until) {
      try { await one(queue.shift()); kept++; } catch (e) { failed++; console.error('outlier image', String(e.message || e).slice(0, 150)); }
    }
  }));
  cache.inboxAt = 0;
  return { imagesKept: kept, ...(failed ? { imagesFailed: failed } : {}), ...(queue.length ? { imagesLeft: queue.length } : {}) };
}
const keepImagesSafely = () => keepImages().catch((e) => ({ imageError: String(e.message || e).slice(0, 200) }));
// Tags picks that have no funnel notes yet with the creators they suit and the stage (Harsh, Dec 24, Funnel Playbook).
// Works in batches until its time is up; the board asks again for whatever is left.
async function tagFunnels(byCode = new Map(), ms = 40000) {
  const until = Date.now() + ms;
  cache.inboxAt = 0;
  const todo = (await readInbox()).rows.filter((r) => r.funnel == null).map((r) => ({ ...r, caption: byCode.get(codeOf(r.link))?.caption }));
  if (!todo.length) return { funnelTagged: 0 };
  const have = (await notion('GET', `/data_sources/${INBOX_DS}`)).properties || {};
  const add = {};
  if (!Object.keys(have).some((n) => FUNNEL_RE.test(n))) add.Funnel = { multi_select: { options: CREATORS.flatMap((c) => ['TOF', 'MOF', 'BOF'].map((s) => ({ name: `${c.name} · ${s}` }))) } };
  if (!Object.keys(have).some((n) => FUNNEL_NOTES_RE.test(n))) add['Funnel notes'] = { rich_text: {} };
  if (Object.keys(add).length) await notion('PATCH', `/data_sources/${INBOX_DS}`, { properties: add });
  const funnelCol = Object.keys(have).find((n) => FUNNEL_RE.test(n)) || 'Funnel';
  const notesCol = Object.keys(have).find((n) => FUNNEL_NOTES_RE.test(n)) || 'Funnel notes';
  let tagged = 0;
  for (let i = 0; i < todo.length && Date.now() < until; i += 10) {
    const found = await funnelFit(todo.slice(i, i + 10));
    for (const [id, fits] of found) {
      const notes = fits.length ? fits.map((f) => `${f.creator} ${f.stage}: ${f.how}`).join('\n') : NO_FIT;
      await notion('PATCH', `/pages/${id}`, { properties: { [funnelCol]: { multi_select: fits.map((f) => ({ name: `${f.creator} · ${f.stage}` })) }, [notesCol]: { rich_text: [{ text: { content: notes.slice(0, 1900) } }] } } });
      tagged++;
    }
  }
  cache.inboxAt = 0;
  const left = todo.length - tagged;
  return { funnelTagged: tagged, ...(left ? { funnelLeft: left } : {}) };
}
const tagFunnelsSafely = (byCode, ms) => tagFunnels(byCode, ms).catch((e) => ({ funnelError: String(e.message || e).slice(0, 200) }));
async function setType(id, type) {
  const page = await notion('GET', `/pages/${id}`);
  const col = Object.keys(page.properties || {}).find((n) => TYPE_RE.test(n));
  if (!col) throw new Error('The outlier inbox has no Content type column yet');
  await notion('PATCH', `/pages/${id}`, { properties: { [col]: { select: { name: type } } } });
  const row = cache.inbox?.rows.find((r) => r.id === page.id); if (row) row.type = type;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'POST') {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (b.action === 'reels') {
      if (!(await keyIsGood(b.key))) return res.status(401).json({ error: 'Bad collector key' });
      try { return res.status(200).json({ ok: true, ...(await saveReelNumbers(Array.isArray(b.items) ? b.items : [])), ...(await keepImagesSafely()) }); }
      catch (e) { return res.status(502).json({ error: String(e.message || e).slice(0, 300) }); }
    }
    if (b.action === 'carousels') {
      if (!(await keyIsGood(b.key))) return res.status(401).json({ error: 'Bad collector key' });
      try { return res.status(200).json({ ok: true, ...(await addCarousels(Array.isArray(b.items) ? b.items : [])), ...(await tagFunnelsSafely(new Map((Array.isArray(b.items) ? b.items : []).map((i) => [String(i.code), i])), 35000)), ...(await keepImagesSafely()) }); }
      catch (e) { return res.status(502).json({ error: String(e.message || e).slice(0, 600) }); }
    }
    // Run the transcript sweep now (the cron runs it every 10 minutes)
    if (b.action === 'transcribe') {
      if (!(await keyIsGood(b.key))) return res.status(401).json({ error: 'Bad collector key' });
      try { return res.status(200).json({ ok: true, ...(await transcribeApproved()) }); }
      catch (e) { return res.status(502).json({ error: String(e.message || e).slice(0, 300) }); }
    }
    // The collector's --backfill asks which picks still lack numbers or a thumbnail, then revisits only those accounts.
    if (b.action === 'picks') {
      if (!(await keyIsGood(b.key))) return res.status(401).json({ error: 'Bad collector key' });
      try {
        cache.inboxAt = 0;
        const { rows } = await readInbox();
        const picks = rows.map((r) => ({ code: codeOf(r.link), account: String(r.account || '').replace(/^@/, ''), missing: r.comments == null || !r.thumb }))
          .filter((r) => r.code && r.account && (b.all || r.missing));
        return res.status(200).json({ ok: true, picks });
      } catch (e) { return res.status(502).json({ error: String(e.message || e).slice(0, 300) }); }
    }
  }
  // Vercel's scheduler has its own key, not the dashboard password, so it is let in before the password check. It stood
  // after it from Dec 27 to Jan 2: every run got a 401 and no approved outlier was ever transcribed (Harsh, Jan 2).
  if (req.method === 'GET' && req.query?.cron === 'transcribe') {
    if (!cronAllowed(req)) return res.status(401).json({ error: 'Cron only' });
    try {
      const out = await transcribeApproved();
      console.log(`outlier transcripts: ${out.filled.length} filled, ${out.waiting.length} with no card found, ${out.left} left for the next run`);
      return res.status(200).json({ ok: true, ...out });
    } catch (e) { console.error('outlier transcripts', e.message); return res.status(500).json({ error: String(e.message || e).slice(0, 300) }); }
  }
  if (!checkAuth(req)) return res.status(401).json({ error: 'Wrong or missing password' });
  try {
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      if (body.action === 'categorize') {
        cache.inboxAt = 0;
        const done = await sortPicks((await readInbox()).rows);
        const fun = await tagFunnels(new Map(), 60000);
        return res.status(200).json({ ok: true, ...done, ...fun, inbox: (await readInbox()).rows });
      }
      const id = String(body.id || '').replace(/-/g, '');
      if (!/^[0-9a-f]{32}$/i.test(id)) return res.status(400).json({ error: 'Missing or bad outlier id' });
      if (body.type !== undefined) {
        if (!Object.hasOwn(CONTENT_TYPES, body.type)) return res.status(400).json({ error: `Type must be one of ${Object.keys(CONTENT_TYPES).join(', ')}` });
        await setType(id, body.type);
        return res.status(200).json({ ok: true, id, type: body.type });
      }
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
    return res.status(200).json({ ...(stats || {}), inboxUrl: INBOX_URL, contentTypes: CONTENT_TYPES, creators: CREATORS.map((c) => c.name), inbox: inbox.rows || null, inboxColumns: inbox.columns || [], inboxError: inbox.error || null });
  } catch (e) { return res.status(502).json({ error: String(e.message || e).slice(0, 300) }); }
}
