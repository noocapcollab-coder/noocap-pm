// Posted links, found on their own (Harsh, Nov 15): when a sponsor video's post date comes, the PM looks at the
// creator's own feeds for the post, writes the links on the card, moves the card to 12- Posted and the deal to Posted.
// From there the normal flow runs (posted-links email to the brand, invoice draft in Approvals).
//   Instagram: Zernio, which syncs every reel on a connected account, also ones posted from the phone (ZERNIO_API_KEY).
//   YouTube:   the channel's public feed (youtube.com/feeds/videos.xml?channel_id=...), free and needs no key.
// Only creators listed in POSTED_LINK_CREATORS are watched. Nothing is guessed: two possible posts, or none a day
// after the post date, means a Discord ping instead.
import { notion, plain } from './notion.js';
import { discord, log } from './briefs.js';
import { todayIST } from './tools.js';

// creator -> where their posts are. Add a creator here once their accounts are connected.
export const POSTED_LINK_CREATORS = {
  Lindsay: { zernioAccount: '6ae20c15861c17bfb82dd8eb', youtubeChannel: process.env.YT_CHANNEL_LINDSAY || 'UCgugjY9T1jv41UcKmaZ5NLQ' /* youtube.com/@AutomateAIConsulting */ },
};

const DAY = 864e5;
const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w@\s.]/g, ' ');
// "Readdy AI" -> ["readdy"], "Teamily AI" -> ["teamily"], "PromoCut" -> ["promocut"]. Generic words never match alone.
const GENERIC = new Set(['ai', 'app', 'the', 'inc', 'io', 'co', 'labs', 'lab', 'hq', 'tech', 'studio', 'video', 'tools']);
export function brandKeys(brand) {
  const base = String(brand || '').replace(/\s*[×x]\s+.*$/i, '').trim();
  const parts = words(base).split(/\s+/).filter((w) => w.length >= 3 && !GENERIC.has(w));
  const joined = words(base).replace(/\s+/g, '');
  return [...new Set([...parts, joined.length >= 4 ? joined : null].filter(Boolean))];
}
export function mentionsBrand(text, brand) {
  const t = words(text).replace(/\s+/g, ' ');
  const flat = t.replace(/[\s.]/g, '');
  return brandKeys(brand).some((k) => new RegExp(`(^|[^a-z0-9])@?${k}([^a-z0-9]|$)`).test(t) || (k.length >= 6 && flat.includes(k)));
}
// Posts published from 2 days before the post date to 5 days after, that name the brand
export function matchPosts(posts, { brand, postDate }) {
  const start = Date.parse(postDate) - 2 * DAY;
  const end = Date.parse(postDate) + 6 * DAY;
  return posts.filter((p) => { const at = Date.parse(p.at); return at >= start && at <= end && mentionsBrand(p.text, brand); });
}

export async function instagramPosts(accountId, fromDate) {
  const key = process.env.ZERNIO_API_KEY;
  if (!key || !accountId) return null;
  const u = `https://zernio.com/api/v1/analytics?accountId=${accountId}&platform=instagram&fromDate=${fromDate}&limit=40&view=summary`;
  const r = await fetch(u, { headers: { Authorization: `Bearer ${key}` } });
  if (!r.ok) throw new Error(`Zernio ${r.status}`);
  const j = await r.json();
  return (j.posts || []).map((p) => ({ platform: 'instagram', url: p.platformPostUrl || p.platforms?.[0]?.platformPostUrl, text: p.content || '', at: p.publishedAt })).filter((p) => p.url);
}

export function parseYoutubeFeed(xml) {
  return String(xml || '').split('<entry>').slice(1).map((e) => {
    const g = (re) => (e.match(re) || [])[1] || '';
    const id = g(/<yt:videoId>([^<]+)</);
    return { platform: 'youtube', url: id ? `https://www.youtube.com/shorts/${id}` : g(/<link rel="alternate" href="([^"]+)"/), text: `${g(/<title>([^<]*)</)} ${g(/<media:description>([\s\S]*?)<\/media:description>/)}`, at: g(/<published>([^<]+)</) };
  }).filter((p) => p.url);
}
// YouTube Shorts, three ways, first one that works wins (Harsh, Nov 15: "we need a way to get the YouTube links"):
//  1. YouTube Data API with a free key (YOUTUBE_API_KEY, no billing): the channel's uploads with full descriptions.
//     A Short's title often skips the brand ("Start a Website Agency With This AI Tool" was Readdy's), the description has it.
//  2. The channel's public feed (titles + descriptions, no key). YouTube sometimes answers 404 to servers.
//  3. The channel's Shorts page, then each new Short's own page for its description and date.
export async function youtubePosts(channelId) {
  if (!channelId) return null;
  const errs = [];
  if (process.env.YOUTUBE_API_KEY) {
    try { return await youtubeApiPosts(channelId, process.env.YOUTUBE_API_KEY); } catch (e) { errs.push(e.message); }
  }
  try {
    const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`);
    if (r.ok) { const list = parseYoutubeFeed(await r.text()); if (list.length) return list; }
    else errs.push(`feed ${r.status}`);
  } catch (e) { errs.push(`feed ${e.message}`); }
  try { return await youtubePagePosts(channelId); } catch (e) { errs.push(`page ${e.message}`); }
  throw new Error(`YouTube: ${errs.join('; ')}`);
}

export async function youtubeApiPosts(channelId, key) {
  const uploads = 'UU' + channelId.slice(2); // a channel's uploads playlist is its id with UC -> UU
  const pl = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=25&playlistId=${uploads}&key=${key}`).then((r) => r.json());
  if (pl.error) throw new Error(`API ${pl.error.code}: ${pl.error.message}`);
  const ids = (pl.items || []).map((i) => i.contentDetails?.videoId).filter(Boolean);
  if (!ids.length) return [];
  const v = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${ids.join(',')}&key=${key}`).then((r) => r.json());
  if (v.error) throw new Error(`API ${v.error.code}: ${v.error.message}`);
  return (v.items || []).map((x) => ({ platform: 'youtube', url: `https://www.youtube.com/shorts/${x.id}`, text: `${x.snippet?.title || ''} ${x.snippet?.description || ''} ${(x.snippet?.tags || []).join(' ')}`, at: x.snippet?.publishedAt }));
}

const UA = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'CONSENT=YES+1' };
export function shortIdsFromPage(html) {
  return [...new Set([...String(html || '').matchAll(/"\/shorts\/([\w-]{11})"/g)].map((m) => m[1]))];
}
export function shortFromPage(id, html) {
  const h = String(html || '');
  const g = (re) => { const m = h.match(re); return m ? m[1] : ''; };
  const unesc = (t) => { try { return JSON.parse(`"${t}"`); } catch { return t; } };
  const title = unesc(g(/"title":\{"simpleText":"((?:[^"\\]|\\.)*)"/) || g(/<meta name="title" content="([^"]*)"/));
  const desc = unesc(g(/"shortDescription":"((?:[^"\\]|\\.)*)"/) || g(/"attributedDescription":\{"content":"((?:[^"\\]|\\.)*)"/));
  return { platform: 'youtube', url: `https://www.youtube.com/shorts/${id}`, text: `${title} ${desc}`, at: g(/"publishDate":"([^"]+)"/) || g(/"uploadDate":"([^"]+)"/), raw: h };
}
async function youtubePagePosts(channelId) {
  const list = await fetch(`https://www.youtube.com/channel/${channelId}/shorts`, { headers: UA });
  if (!list.ok) throw new Error(String(list.status));
  const ids = shortIdsFromPage(await list.text()).slice(0, 8);
  const out = [];
  for (const id of ids) {
    const r = await fetch(`https://www.youtube.com/shorts/${id}`, { headers: UA }).catch(() => null);
    if (!r?.ok) continue;
    const p = shortFromPage(id, await r.text());
    // the description can be cut short in the page data; the brand still shows up somewhere on the page
    out.push({ platform: 'youtube', url: p.url, text: `${p.text} ${p.raw.length < 3e6 ? (p.raw.match(/"shortDescription":"[^"]*"|#\w+/g) || []).join(' ') : ''}`, at: p.at });
  }
  return out;
}

// Writes each link to the card's matching column (IG Link / YT Link / TikTok Link, or Posted URL) and moves it to 12
async function writeCard(cardId, found, done = true) {
  const page = await notion('GET', `/pages/${cardId}`);
  const props = page.properties || {};
  const col = (re) => Object.keys(props).find((k) => props[k].type === 'url' && re.test(k));
  const out = {};
  const ig = found.find((p) => p.platform === 'instagram');
  const yt = found.find((p) => p.platform === 'youtube');
  const igCol = col(/^(ig|instagram)\b/i); const ytCol = col(/^(yt|youtube)\b/i); const postedCol = col(/posted/i);
  if (ig && igCol && !props[igCol].url) out[igCol] = { url: ig.url };
  if (yt && ytCol && !props[ytCol].url) out[ytCol] = { url: yt.url };
  if (postedCol && !props[postedCol].url && (ig || yt)) out[postedCol] = { url: (ig || yt).url };
  const st = Object.keys(props).find((k) => k.toLowerCase() === 'status');
  if (st && done) {
    const opt = props[st].type === 'status' ? 'status' : 'select';
    out[st] = { [opt]: { name: '12- Posted' } };
  }
  if (Object.keys(out).length) await notion('PATCH', `/pages/${cardId}`, { properties: out });
}

// deal: from openDeals; video: from videoInfo (num, postDate, id, title, url)
export async function findPostedLinks(deal, video, report = { drafts: [], errors: [] }) {
  const where = POSTED_LINK_CREATORS[deal.creator];
  if (!where || !video || !(video.num >= 10 && video.num <= 12) || !video.postDate) return null;
  const today = todayIST();
  if (video.postDate > today) return null; // not due yet
  if (Date.parse(today) - Date.parse(video.postDate) > 10 * DAY) return null; // old card, leave it to a person
  const from = new Date(Date.parse(video.postDate) - 2 * DAY).toISOString().slice(0, 10);
  const [ig, yt] = await Promise.all([
    instagramPosts(where.zernioAccount, from).catch((e) => { report.errors.push(`posted links IG ${deal.brand}: ${e.message}`); return null; }),
    youtubePosts(where.youtubeChannel).catch((e) => { report.errors.push(`posted links YT ${deal.brand}: ${e.message}`); return null; }),
  ]);
  const igHits = ig ? matchPosts(ig, { brand: deal.brand, postDate: video.postDate }) : [];
  const ytHits = yt ? matchPosts(yt, { brand: deal.brand, postDate: video.postDate }) : [];
  const lateBy = Math.floor((Date.parse(today) - Date.parse(video.postDate)) / DAY);
  const once = async (event, mark, text) => {
    const seen = await notion('POST', `/data_sources/4215bfda-0191-4e77-a40b-4c2d8b6e0d70/query`, { page_size: 1, filter: { and: [{ property: 'Event', title: { starts_with: event } }, { property: 'Details', rich_text: { contains: mark } }] } }).then((r) => (r.results || []).length > 0).catch(() => true);
    if (seen) return;
    await discord(text, 'pm');
    await log({ event: `${event}: ${deal.brand} × ${deal.creator}`, outcome: 'Alert', email: { messageId: '' }, deal, details: mark, area: 'Brand deals', creator: deal.creator }).catch(() => {});
  };
  if (igHits.length > 1 || ytHits.length > 1) {
    await once('Posted links unclear', `${video.id} several`, `🔎 **${deal.brand} × ${deal.creator}**: I found more than one post naming ${deal.brand} around ${video.postDate}, so I didn't pick one.\n${[...igHits, ...ytHits].map((p) => `• ${p.url}`).join('\n')}\nAdd the right link on the card and set it to 12- Posted. → ${video.url}`);
    return null;
  }
  // The card already has its Instagram link (put there by hand or an earlier run): only a missing YouTube Short is looked for
  const had = `${video.postedUrl || ''}\n${deal.postedLinks || ''}`;
  const hadIg = /instagram\.com/i.test(had);
  // hadIg must be declared before `found` uses it: commit 61dedcc read it first and every heartbeat failed with
  // "Cannot access 'hadIg' before initialization" on Gamut x Lindsay (system check, Nov 15)
  const found = [...(hadIg ? [] : igHits), ...ytHits];
  if (hadIg && !ytHits.length) return null;
  if (!igHits.length && !hadIg) {
    if (lateBy >= 1) await once('Posted links not found', `${video.id} none`, `🔎 **${deal.brand} × ${deal.creator}** was due to go live ${video.postDate}, but I can't find a ${ig ? 'reel' : 'post'} naming ${deal.brand} on ${deal.creator}'s Instagram${ig ? '' : ' (Zernio isn\'t connected to the PM yet)'}. If it's live, add the link on the card and set it to 12- Posted. → ${video.url}`);
    return null;
  }
  const links = [...new Set([...String(deal.postedLinks || '').split(/\s+/).filter((u) => /^https?:/.test(u)), ...found.map((p) => p.url)])].join('\n');
  deal.postedLinks = links;
  // 12- Posted only when every platform in the deal is live (Fotor x Duncan, Dec 24); until then the card stays where it is
  const { missingPlatforms, MARK } = await import('./postgate.js');
  const missing = video.num === 12 ? [] : missingPlatforms(deal, `${links}\n${video.postedUrl || ''}`);
  await writeCard(video.id, found, !missing.length);
  if (missing.length) { deal.nextAction = `${MARK}: no live ${missing.join(' or ')} link`; await notion('PATCH', `/pages/${deal.id}`, { properties: { 'Next Action': { rich_text: [{ type: 'text', text: { content: deal.nextAction } }] } } }).catch(() => {}); }
  await log({ event: `Posted links found: ${deal.brand} × ${deal.creator}`, outcome: 'Changed', email: { messageId: '' }, deal, details: `${video.id} ${links}`, area: 'Brand deals', creator: deal.creator }).catch(() => {});
  await discord(`🔗 **Live: ${deal.brand} × ${deal.creator}**\n${found.map((x) => `• ${x.platform === 'instagram' ? 'Instagram' : 'YouTube'}: ${x.url}`).join('\n')}\n${missing.length ? `Still missing: ${missing.join(', ')}. The card stays at ${video.status} until it is live everywhere.` : 'Card moved to 12- Posted, so the posted-links email and the invoice draft come next.'}`, 'pm').catch(() => {});
  report.drafts.push(`Posted links found: ${deal.brand} × ${deal.creator}`);
  return { found, num: missing.length ? video.num : 12 };
}
