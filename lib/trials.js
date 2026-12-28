// Trial reels: how the Instagram trial reels we post through Zernio are doing, per creator (Harsh, Nov 16).
// Only posts Zernio itself marks as trial reels (isTrialReel) count. Hook variants of the same video are grouped
// into one batch. Account-wide numbers (followers) are left out on purpose: this tab is trial reels only.

const API = 'https://zernio.com/api/v1';
const TTL = 10 * 60 * 1000;
const MAX_PAGES = 25; // 1,000 posts
let cache = null;

async function z(path, params = {}) {
  const key = process.env.ZERNIO_API_KEY || process.env.Zernio_key || process.env.ZERNIO_KEY;
  if (!key) throw new Error('The Zernio key (Zernio_key or ZERNIO_API_KEY) is not set in Vercel, or this deploy is older than the key, so trial reel numbers cannot load yet');
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
  const r = await fetch(`${API}${path}${qs ? '?' + qs : ''}`, { headers: { Authorization: `Bearer ${key}` } });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = null; }
  if (!r.ok) throw new Error(`Zernio ${path} ${r.status}: ${(j && (j.error || j.message)) || t.slice(0, 160)}`);
  return j;
}

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const day = (iso) => String(iso || '').slice(0, 10);

// A trial reel is an Instagram reel published through Zernio that was not shared to the main feed.
export function isTrial(p) {
  const pl = (p.platforms && p.platforms[0]) || {};
  const ig = (p.platform || pl.platform) === 'instagram';
  const reel = !p.mediaProductType || p.mediaProductType === 'REELS';
  return ig && reel && p.isSharedToFeed !== true && (p.status || pl.status) === 'published';
}

// The opening line of the caption, used as the batch name (hook variants of one video share a caption)
export function captionKey(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 140);
}
export function captionTitle(text) {
  const first = String(text || '').split('\n').map((s) => s.trim()).find(Boolean) || 'Untitled reel';
  return first.length > 90 ? first.slice(0, 87) + '…' : first;
}

export function reelRow(p) {
  const a = p.analytics || {};
  const pl = (p.platforms && p.platforms[0]) || {};
  const views = n(a.views || a.impressions);
  return {
    id: p.latePostId || p._id, url: p.platformPostUrl || pl.platformPostUrl || '', at: p.publishedAt || p.scheduledFor || null,
    accountId: pl.accountId || p.accountId || '', username: pl.accountUsername || '', profileId: p.profileId || '',
    caption: p.content || '', title: p.title || '', thumb: p.thumbnailUrl || '',
    views, reach: n(a.reach), likes: n(a.likes), comments: n(a.comments), shares: n(a.shares), saves: n(a.saves),
    follows: a.follows == null ? null : n(a.follows),
    avgWatchSec: a.igReelsAvgWatchTime ? Math.round(n(a.igReelsAvgWatchTime) / 100) / 10 : null,
    lengthSec: a.videoDurationSeconds ? n(a.videoDurationSeconds) : null,
    skipRate: a.reelsSkipRate == null ? null : n(a.reelsSkipRate),
    engagement: a.engagementRate == null ? null : n(a.engagementRate),
    updated: a.lastUpdated || null,
  };
}

const sum = (xs, k) => xs.reduce((s, x) => s + (x[k] || 0), 0);

// "Duncan trial reel Hook 2 V1 Pixel Game" -> "Hook 2 V1 Pixel Game"
export const cleanTitle = (t) => String(t || '').replace(/^\S+\s+trial reel\s+/i, '').trim();
const pid = (x) => (x && typeof x === 'object' ? x._id : x) || '';

// posts: Zernio analytics rows. trials: [{ id, title, accountId, at, url }] from /v1/posts where isTrialReel is true
// (when given, only those count, and trials not yet in analytics show as just posted). accounts, profiles: from Zernio.
export function summarize({ posts = [], trials = null, accounts = [], profiles = [], upcoming = [] }, now = new Date()) {
  let reels = posts.filter(isTrial).map(reelRow);
  if (trials) {
    const byId = Object.fromEntries(trials.map((t) => [t.id, t]));
    reels = reels.filter((r) => byId[r.id]).map((r) => ({ ...r, title: cleanTitle(byId[r.id].title) }));
    const seen = new Set(reels.map((r) => r.id));
    for (const t of trials) if (!seen.has(t.id)) reels.push({ ...reelRow({ latePostId: t.id, content: t.caption || '', publishedAt: t.at, platformPostUrl: t.url, platforms: [{ accountId: t.accountId, accountUsername: t.username }] }), title: cleanTitle(t.title), pending: true });
  }
  reels.sort((a, z) => String(z.at).localeCompare(String(a.at)));
  const profName = Object.fromEntries(profiles.map((p) => [p._id, p.name]));
  const igAccounts = accounts.filter((a) => a.platform === 'instagram' || !a.platform);

  const creators = igAccounts.map((acc) => {
    const mine = reels.filter((r) => r.accountId === acc._id || (!r.accountId && r.username === acc.username));
    const soon = upcoming.filter((x) => x.accountId === acc._id).length;
    const batches = {};
    for (const r of mine) {
      const k = captionKey(r.caption) || r.id;
      (batches[k] ||= { title: captionTitle(r.caption), reels: [] }).reels.push(r);
    }
    // Trial reels still waiting to post join their video (same caption) as "coming up"
    for (const u of upcoming.filter((x) => x.accountId === acc._id)) {
      const k = captionKey(u.caption) || u.id;
      (batches[k] ||= { title: captionTitle(u.caption), reels: [] }).reels.push({ ...reelRow({ latePostId: u.id, content: u.caption }), title: cleanTitle(u.title), at: u.at, upcoming: true });
    }
    const batchList = Object.values(batches).map((b) => {
      b.reels.sort((a, z) => (a.upcoming - z.upcoming) || (z.views - a.views) || String(a.at).localeCompare(String(z.at)));
      const nm = splitNames(b.reels.map((r) => r.title));
      b.reels.forEach((r, i) => { r.version = nm.versions[i] || ''; });
      b.name = nm.name && nm.name.length >= 4 ? nm.name : '';
      b.upcoming = b.reels.filter((r) => r.upcoming).length;
      b.nextAt = b.reels.filter((r) => r.upcoming).map((r) => r.at).sort()[0] || null;
      const first = b.reels.filter((r) => !r.upcoming).reduce((m, r) => (!m || String(r.at) < String(m) ? r.at : m), null);
      return { title: b.title, name: b.name, upcoming: b.upcoming, nextAt: b.nextAt, postedAt: first, count: b.reels.length, views: sum(b.reels, 'views'), reach: sum(b.reels, 'reach'), saves: sum(b.reels, 'saves'), shares: sum(b.reels, 'shares'), comments: sum(b.reels, 'comments'), likes: sum(b.reels, 'likes'), best: b.reels[0], reels: b.reels };
    }).sort((a, z) => (z.upcoming ? 1 : 0) - (a.upcoming ? 1 : 0) || String(z.postedAt || z.nextAt).localeCompare(String(a.postedAt || a.nextAt)));
    const views = sum(mine, 'views');
    const counted = mine.filter((r) => !r.pending);
    const followsKnown = mine.filter((r) => r.follows != null);
    return {
      accountId: acc._id, username: acc.username, name: profName[pid(acc.profileId)] || acc.displayName || acc.username,
      picture: acc.profilePicture || '',
      reels: mine.length, upcoming: soon, batches: batchList.length, views, reach: sum(mine, 'reach'), perReel: counted.length ? Math.round(views / counted.length) : 0,
      likes: sum(mine, 'likes'), comments: sum(mine, 'comments'), shares: sum(mine, 'shares'), saves: sum(mine, 'saves'),
      follows: followsKnown.length ? sum(followsKnown, 'follows') : null,
      best: mine.slice().sort((a, z) => z.views - a.views)[0] || null,
      firstAt: mine.reduce((m, r) => (!m || String(r.at) < String(m) ? r.at : m), null), lastAt: mine[0]?.at || null,
      batchList,
    };
  }).sort((a, z) => z.views - a.views);

  const connected = new Set(igAccounts.map((a) => pid(a.profileId)));
  const waiting = profiles.filter((p) => p.name && !p.isDefault && p.name !== 'Default' && !connected.has(p._id)).map((p) => p.name);
  const last7 = new Date(now.getTime() - 7 * 864e5).toISOString();
  return {
    generated_at: now.toISOString(),
    totals: {
      creators: creators.filter((c) => c.reels).length, reels: reels.length, views: sum(reels, 'views'), reach: sum(reels, 'reach'),
      saves: sum(reels, 'saves'), shares: sum(reels, 'shares'), comments: sum(reels, 'comments'), likes: sum(reels, 'likes'),
      reels7d: reels.filter((r) => String(r.at) >= last7).length,
    },
    creators, waiting,
    updated: reels.reduce((m, r) => (r.updated && (!m || r.updated > m) ? r.updated : m), null),
  };
}

async function allPosts(fromDate) {
  const out = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const j = await z('/analytics', { source: 'late', platform: 'instagram', fromDate, limit: 40, page });
    out.push(...(j.posts || []));
    if (!j.pagination || page >= (j.pagination.pages || 1)) break;
  }
  return out;
}

// Every post Zernio marks as a trial reel (title, account, link), newest first
// Trial reels waiting to go out (scheduled in Zernio), soonest first
async function scheduledTrials() {
  const j = await z('/posts', { status: 'scheduled', platform: 'instagram', limit: 40, page: 1, fields: '_id,title,content,platforms,scheduledFor' });
  const out = [];
  for (const p of j.posts || []) for (const pl of p.platforms || []) {
    if (pl.platform !== 'instagram' || !(pl.isTrialReel || pl.platformSpecificData?.trialParams)) continue;
    out.push({ id: p._id, title: p.title || '', caption: p.content || '', accountId: pid(pl.accountId), at: p.scheduledFor || null });
  }
  return out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

// The words every version's title shares is the video's name; what's left is the version ("Lindsay ads trial 03
// contrarian" and "… 07 reveal" -> video "Lindsay ads trial", versions "03 contrarian", "07 reveal") (Harsh, Nov 30)
export function splitNames(titles = []) {
  const words = titles.map((t) => String(t || '').trim().split(/\s+/).filter(Boolean));
  if (!words.length || words.some((w) => !w.length)) return { name: '', versions: titles.map(() => '') };
  let n = 0;
  while (words.every((w) => w.length > n + 0 && w[n] && w[n].toLowerCase() === words[0][n].toLowerCase()) && words.every((w) => w.length > n + 1)) n++;
  if (titles.length === 1) n = Math.max(0, words[0].length - 1);
  const name = words[0].slice(0, n).join(' ').replace(/[\s:·-]+$/, '');
  return { name, versions: words.map((w) => w.slice(n).join(' ').replace(/^[\s:·-]+/, '').replace(/[_-]+/g, ' ')) };
}

async function trialPosts() {
  const out = [];
  // Instagram only: reading the newest 400 posts of every platform, TikTok, YouTube and LinkedIn posts pushed all trials
  // from before Nov 30 off the page, so totals and the usual views were wrong (Dec 28)
  for (let page = 1; page <= MAX_PAGES; page++) {
    const j = await z('/posts', { status: 'published', platform: 'instagram', limit: 40, page, fields: '_id,title,content,platforms' });
    for (const p of j.posts || []) for (const pl of p.platforms || []) {
      if (pl.platform !== 'instagram' || !pl.isTrialReel) continue;
      const acc = pl.accountId || {};
      out.push({ id: p._id, title: p.title || '', caption: p.content || '', accountId: pid(acc), username: acc.username || '', at: pl.publishedAt || null, url: pl.platformPostUrl || '' });
    }
    if (!j.pagination || page >= (j.pagination.pages || 1)) break;
  }
  return out;
}

export async function trialsData({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cache.at < TTL) return cache.data;
  const fromDate = new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10);
  const [posts, trials, acc, prof, upcoming] = await Promise.all([allPosts(fromDate), trialPosts().catch(() => null), z('/accounts'), z('/profiles').catch(() => ({ profiles: [] })), scheduledTrials().catch(() => [])]);
  const accounts = (Array.isArray(acc) ? acc : acc.accounts || []).filter((a) => a.platform === 'instagram' && a.isActive !== false);
  const data = summarize({ posts, trials, accounts, profiles: prof.profiles || [], upcoming });
  cache = { at: Date.now(), data };
  return data;
}

// ---------- Add a trial reel from the HQ (Harsh, Nov 30) ----------
// Paste a Google Drive video link, pick the creator, and it goes to Instagram as a trial reel through Zernio: right away
// when the account's last trial reel is older than the gap, otherwise at the next free slot (gap after the last one).
// Before posting it reads the caption's "Comment KEYWORD" and checks that keyword has a lead magnet on the creator's board.

export function driveFileId(link) {
  const s = String(link || '').trim();
  const m = s.match(/drive\.google\.com\/file\/d\/([\w-]{20,})/) || s.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([\w-]{20,})/);
  return m ? m[1] : '';
}
export const isDriveFolder = (link) => /drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\//.test(String(link || ''));
export const driveFolderId = (link) => (String(link || '').match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]{10,})/) || [])[1] || '';
// One slot per video: the first at the next free time (null = now), each next one a gap later
export function slotsFor(count, first, gapHours, now = Date.now()) {
  const start = first ? Date.parse(first) : now;
  return [...Array(count)].map((_, i) => (i === 0 ? first : new Date(start + i * gapHours * 36e5).toISOString()));
}
export const driveMediaUrl = (id) => `https://drive.google.com/file/d/${id}/view`;

// "Comment SKILL below" / "comment “PLAN”" / "DM me PLAN" -> SKILL / PLAN
export function ctaKeyword(caption) {
  const t = String(caption || '');
  const m = t.match(/\bcomment\s+(?:the\s+word\s+)?["“'‘]?([A-Za-z0-9]{2,24})["”'’]?/i) || t.match(/\bDM\s+me\s+["“'‘]?([A-Za-z0-9]{2,24})["”'’]?/i);
  return m ? m[1].toUpperCase() : '';
}

// Next time this account may get a trial reel: now if its last one (posted or scheduled) is older than the gap.
export function nextSlot(times = [], gapHours = 2, now = Date.now()) {
  const last = times.map((t) => Date.parse(t)).filter(Number.isFinite).sort((a, b) => b - a)[0];
  const slot = last ? last + gapHours * 36e5 : now;
  return slot <= now + 60e3 ? null : new Date(slot).toISOString(); // null = publish now
}

const firstLetters = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 3);
async function boardFor(creatorName) {
  const { BOARDS } = await import('./tools.js');
  return BOARDS.find((b) => firstLetters(b.creator) === firstLetters(creatorName)) || null;
}

// The creator's board card for this video (its Drive link is on the card) and the card that owns the keyword's lead magnet
export async function lookupCard({ creator, fileId, keyword, ids = [] }) {
  const board = await boardFor(creator);
  if (!board) return { board: null };
  const { queryAll, plain } = await import('./notion.js');
  const pages = await queryAll(board.ds, undefined, { maxPages: 20 }).catch(() => []);
  const text = (p, re) => Object.entries(p.properties || {}).filter(([k]) => re.test(k)).map(([, v]) => plain(v) || '').join('\n');
  const title = (p) => text(p, /^(video|video title|name|idea|title)$/i) || 'Untitled';
  const urlOf = (p, re) => { const e = Object.entries(p.properties || {}).find(([k, v]) => re.test(k) && v.type === 'url'); return e ? e[1].url || '' : ''; };
  const card = [fileId, ...ids].filter(Boolean).map((id) => pages.find((p) => JSON.stringify(p.properties || {}).includes(id))).find(Boolean) || null;
  const caption = card ? text(card, /^caption$/i) : '';
  const kw = keyword || ctaKeyword(caption);
  let magnet = null;
  if (kw) {
    const re = new RegExp(`\\b(comment|dm me)\\s+(?:the\\s+word\\s+)?["“'‘]?${kw}\\b`, 'i');
    const owners = pages.filter((p) => re.test(text(p, /caption|script|description|cta|hook/i)) || re.test(title(p)));
    const withLink = owners.find((p) => urlOf(p, /^lead magnet$/i)) || null;
    magnet = withLink ? { link: urlOf(withLink, /^lead magnet$/i), card: title(withLink) } : null;
  }
  const status = card ? (Object.values(card.properties || {}).find((v) => (v.type === 'status' || v.type === 'select') && /^\d+(\.\d+)?-\s/.test(v.status?.name || v.select?.name || '')) || {}) : {};
  return { board: board.creator, card: card ? { id: card.id, title: title(card), caption, status: status.status?.name || status.select?.name || '' } : null, keyword: kw, magnet };
}

async function zPost(path, body, idem) {
  const key = process.env.ZERNIO_API_KEY || process.env.Zernio_key || process.env.ZERNIO_KEY;
  if (!key) throw new Error('The Zernio key is not set in Vercel');
  const r = await fetch(`${API}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(idem ? { 'Idempotency-Key': idem } : {}) }, body: JSON.stringify(body) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = null; }
  if (!r.ok && r.status !== 409) throw new Error(`Zernio ${path} ${r.status}: ${(j && (j.error || j.message)) || t.slice(0, 200)}`);
  return { status: r.status, ...(j || {}) };
}

// Trial reels this account already has scheduled or just published (for the gap)
async function accountTrialTimes(accountId) {
  const out = [];
  for (const status of ['scheduled', 'published']) {
    const j = await z('/posts', { status, limit: 40, page: 1, fields: '_id,title,content,platforms,scheduledFor' }).catch(() => ({ posts: [] }));
    for (const p of j.posts || []) for (const pl of p.platforms || []) {
      if (pl.platform !== 'instagram' || pid(pl.accountId) !== accountId) continue;
      if (!(pl.isTrialReel || pl.platformSpecificData?.trialParams)) continue;
      out.push({ id: p._id, at: pl.publishedAt || p.scheduledFor || null, status, caption: p.content || '' });
    }
  }
  return out;
}

export async function trialCheck({ accountId, creator, link, caption = '', gapHours = 2 }) {
  // A folder of hook versions (trial_A, trial_B, trial_C) posts each video as its own trial reel, a gap apart
  let files = [], ids = [];
  const folderId = driveFolderId(link);
  if (folderId) {
    const D = await import('./drive.js');
    const f = await D.folderVideos(folderId).catch((e) => { throw new Error(`Couldn't open that Drive folder (${String(e.message).slice(0, 120)})`); });
    if (!f.files.length) return { ok: false, error: `No videos in the folder${f.name ? ` “${f.name}”` : ''}.` };
    files = f.files.map((x) => ({ id: x.id, name: x.name }));
    ids = [folderId, ...f.parents];
  } else {
    const fileId = driveFileId(link);
    if (!fileId) return { ok: false, error: 'Paste a Google Drive link to a video or to a folder of videos.' };
    files = [{ id: fileId, name: '' }];
  }
  const [found, times] = await Promise.all([lookupCard({ creator, fileId: files[0].id, ids, keyword: ctaKeyword(caption) }), accountTrialTimes(accountId)]);
  const useCaption = String(caption || '').trim() || found.card?.caption || '';
  const keyword = ctaKeyword(useCaption) || found.keyword || '';
  const magnet = keyword && keyword !== found.keyword ? (await lookupCard({ creator, keyword })).magnet : found.magnet;
  const slot = nextSlot(times.map((t) => t.at), gapHours);
  const slots = slotsFor(files.length, slot, gapHours);
  return { ok: true, files: files.map((f, i) => ({ ...f, at: slots[i] })), fileId: files[0].id, caption: useCaption, captionFrom: String(caption || '').trim() ? 'typed' : found.card ? `card “${found.card.title}”` : '', card: found.card?.title || '', cardId: found.card?.id || '', cardStatus: found.card?.status || '', keyword, magnet, slot, queued: times.filter((t) => t.status === 'scheduled').length };
}

export async function trialPost({ accountId, creator, link, caption = '', gapHours = 2, allowNoMagnet = false }) {
  const c = await trialCheck({ accountId, creator, link, caption, gapHours });
  if (!c.ok) throw new Error(c.error);
  if (!c.caption) throw new Error('No caption: type one, or put this video\'s Drive link on its board card with a Caption.');
  if (c.keyword && !c.magnet && !allowNoMagnet) throw new Error(`“${c.keyword}” has no lead magnet on ${creator}'s board yet, so people who comment get nothing. Add the Lead Magnet link on the card, or tick "post anyway".`);
  const D = await import('./drive.js');
  const done = [];
  for (const f of c.files) {
    await D.shareFileForPosting(f.id).catch(() => false); // Zernio fetches it from Drive
    const body = {
      content: c.caption,
      title: `${creator} trial reel ${[c.card || c.keyword, f.name.replace(/\.[a-z0-9]+$/i, '')].filter(Boolean).join(' ')}`.trim(),
      mediaItems: [{ type: 'video', url: driveMediaUrl(f.id) }],
      platforms: [{ platform: 'instagram', accountId, platformSpecificData: { shareToFeed: false, trialParams: { graduationStrategy: 'MANUAL' } } }],
      ...(f.at ? { scheduledFor: f.at, timezone: 'UTC' } : { publishNow: true }),
    };
    const r = await zPost('/posts', body, `hq-trial-${accountId}-${f.id}`);
    done.push({ name: f.name, when: f.at || 'now', duplicate: r.status === 409 });
  }
  cache = null;
  // The card follows the trial reel: 12- Posted once a version is live, Scheduled while all wait (Harsh, Dec 7: David's
  // "5: Claude Code Game Studio (2)" stayed at 10- To Post after version A went up)
  let cardMoved = '';
  const want = trialCardStatus(done, c.cardStatus);
  if (c.cardId && want) cardMoved = await setCardStatus(c.cardId, want).catch(() => '');
  return { ok: true, cardMoved, posts: done, when: done[0]?.when || 'now', duplicate: done.every((d) => d.duplicate), keyword: c.keyword, magnet: c.magnet };
}

// Pure. What the board card should say after trial reels went out: 12- Posted when one posted now, Scheduled when all
// are queued, nothing when the card is already there or further on (12- Posted, 13- Repost, Archive)
export function trialCardStatus(posts = [], current = '') {
  const n = parseInt(String(current || ''), 10);
  if (n >= 12 || /archive/i.test(current)) return '';
  const live = (posts || []).some((p) => p.when === 'now');
  if (live) return '12';
  if (/scheduled/i.test(current)) return '';
  return (posts || []).length ? 'Scheduled' : '';
}

async function setCardStatus(pageId, want) {
  const { notion } = await import('./notion.js');
  const page = await notion('GET', `/pages/${pageId}`);
  const [key, prop] = Object.entries(page.properties || {}).find(([k, v]) => /^status$/i.test(k) && (v.type === 'status' || v.type === 'select')) || [];
  if (!key) return '';
  const ds = page.parent?.data_source_id;
  const schema = ds ? await notion('GET', `/data_sources/${ds}`) : null;
  const opts = schema?.properties?.[key]?.[prop.type]?.options || [];
  const opt = want === 'Scheduled' ? opts.find((o) => /^scheduled$/i.test(o.name)) : opts.find((o) => parseInt(o.name, 10) === Number(want) && !/\./.test(String(o.name).split('-')[0]));
  if (!opt) return '';
  await notion('PATCH', `/pages/${pageId}`, { properties: { [key]: { [prop.type]: { name: opt.name } } } });
  return opt.name;
}
