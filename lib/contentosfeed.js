// What Content OS can't see on its own (Harsh, Jan 2: Duncan asked for monthly views, followers and revenue in one place).
// Content OS reads public pages, so it missed most of Duncan's Instagram and TikTok posts (18 of 64 in November). This
// hands it his connected accounts' posts and follower history from Zernio, and his brand deal money by month from the
// same rows as the revenue dashboard. Server to server only: the caller sends CONTENTOS_KEY in a header.
import { timingSafeEqual } from 'node:crypto';
import { revenueData } from './revenue.js';
import { creatorView } from '../api/revenue.js';
import { agreedRate } from './memory.js';
import { notion, queryAll } from './notion.js';
import { DS } from './tools.js';

const API = 'https://zernio.com/api/v1';
export const FEED_PROFILES = { Duncan: '6af7fefc962bb60d692d113c' };
const TTL = 10 * 60 * 1000;
const cache = new Map();
const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function feedAllowed(key, want = process.env.CONTENTOS_KEY) {
  const a = Buffer.from(String(key || '')), b = Buffer.from(String(want || ''));
  return b.length >= 32 && a.length === b.length && timingSafeEqual(a, b);
}

// Money that arrived, by the month it arrived. A paid row with no date is counted apart, never guessed into a month. Pure.
export function paidByMonth(videos) {
  const months = {}; let undated = 0;
  for (const v of videos || []) {
    if (!v.paid || !n(v.amount)) continue;
    const m = /^\d{4}-\d{2}/.exec(String(v.paidDate || ''))?.[0];
    if (m) months[m] = (months[m] || 0) + n(v.amount); else undated += n(v.amount);
  }
  return { months, undated };
}

// Closed deals whose money is still to come (Harsh, Jan 2), at the full deal amount. "waiting" = invoiced or posted,
// "upcoming" = agreed and being made. Price Agreed is not closed yet (Framia Pro was still asking its own team), and a deal
// with no amount is left out, because a brand that never confirmed a price can't be promised. Pure.
const STEP = { Signed: 'Script in progress', 'Brief Received': 'Script in progress', 'Script Sent': 'Script with the brand', 'Script Approved': 'Script approved', 'In Production': 'Being edited',
  Submitted: 'Video with the brand', Approved: 'Video approved', Posted: 'Waiting for payment', Invoiced: 'Waiting for payment' };
export function dealsToCome(deals) {
  const out = (deals || []).filter((d) => STEP[d.stage] && !d.paused && n(d.amount) > 0)
    .map((d) => ({ brand: String(d.brand || 'Brand').trim(), amount: n(d.amount), group: d.stage === 'Posted' || d.stage === 'Invoiced' ? 'waiting' : 'upcoming', status: STEP[d.stage], live: d.live || null }));
  out.sort((a, b) => b.amount - a.amount);
  const sum = (g) => out.filter((d) => d.group === g).reduce((t, d) => t + d.amount, 0);
  return { deals: out, upcoming: sum('upcoming'), waiting: sum('waiting') };
}
const val = (p) => !p ? null : p.type === 'select' ? p.select?.name || '' : p.type === 'status' ? p.status?.name || '' : p.type === 'checkbox' ? p.checkbox : p.type === 'number' ? p.number : p.type === 'date' ? p.date?.start || '' : p.type === 'url' ? p.url || ''
  : (p.title || p.rich_text || []).map((t) => t.plain_text).join('');
async function openDeals(creator) {
  const pages = await queryAll(DS.deals, { property: 'Creator', select: { equals: creator } });
  return Promise.all(pages.map(async (pg) => {
    const g = (k) => val(pg.properties?.[k]);
    const d = { brand: g('Brand Name'), stage: g('Deal Stage'), paused: g('Paused') === true, amount: n(g('Final Rate USD')) || n(g('Invoice Amount')) || agreedRate(g('Deal Memory')) };
    // A go-live date is shown only once the video is approved and its card is ready to post; before that the card's date is a plan
    const card = d.stage === 'Approved' && (String(g('Linked Video') || '').replace(/-/g, '').match(/[0-9a-f]{32}/i) || [])[0];
    if (card) {
      const c = await notion('GET', `/pages/${card}`).catch(() => null);
      const at = val(c?.properties?.['POST DATE']);
      if (/^(10|11)-|^Scheduled/.test(val(c?.properties?.Status) || '') && at) d.live = at.slice(0, 10);
    }
    return d;
  }));
}

export function feedPost(p) {
  const a = p.analytics || {};
  return { id: p._id, platform: p.platform, url: p.platformPostUrl || p.platforms?.[0]?.platformPostUrl || '', at: p.publishedAt || null,
    title: String(p.title || p.content || '').split('\n').map((s) => s.trim()).find(Boolean)?.slice(0, 120) || 'Untitled post', thumb: p.thumbnailUrl || '',
    views: n(a.views), likes: n(a.likes), comments: n(a.comments), shares: n(a.shares), saves: n(a.saves), secs: n(a.videoDurationSeconds) || null };
}

async function z(path, params) {
  const key = process.env.ZERNIO_API_KEY || process.env.Zernio_key || process.env.ZERNIO_KEY;
  if (!key) throw new Error('Zernio key missing');
  const r = await fetch(`${API}${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${key}` } });
  if (!r.ok) throw new Error(`Zernio ${path} ${r.status}`);
  return r.json();
}
async function posts(profileId, platform, fromDate) {
  const out = [], q = (page) => z('/analytics', { profileId, platform, fromDate, sortBy: 'date', order: 'desc', limit: 40, page });
  const first = await q(1); out.push(...(first.posts || []));
  const pages = Math.min(25, first.pagination?.pages || 1);
  for (let p = 2; p <= pages; p += 4) for (const j of await Promise.all([0, 1, 2, 3].map((i) => p + i).filter((x) => x <= pages).map(q))) out.push(...(j.posts || []));
  return out.map(feedPost);
}

export async function contentosFeed(creator, { fresh = false, now = new Date() } = {}) {
  const profileId = FEED_PROFILES[creator];
  if (!profileId) return null;
  const hit = cache.get(creator);
  if (!fresh && hit && Date.now() - hit.at < TTL) return hit.data;
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 6, 1)).toISOString().slice(0, 10);
  const [ig, tt, fol, rev, open] = await Promise.all([
    posts(profileId, 'instagram', from), posts(profileId, 'tiktok', from),
    z('/accounts/follower-stats', { profileId, granularity: 'daily', fromDate: from }),
    revenueData({}).then((d) => creatorView(creator, d)).then((v) => paidByMonth(v.videos)),
    openDeals(creator).then(dealsToCome).catch((e) => { console.error('contentos deals', e.message); return null; }),
  ]);
  const followers = (fol.accounts || []).map((a) => ({ platform: a.platform, followers: n(a.currentFollowers), history: (fol.stats?.[a._id] || []).map((s) => ({ d: s.date, v: n(s.followers) })) }));
  const data = { creator, from, updated: now.toISOString(), posts: [...ig, ...tt], followers, revenue: rev, deals: open };
  cache.set(creator, { at: Date.now(), data });
  return data;
}
