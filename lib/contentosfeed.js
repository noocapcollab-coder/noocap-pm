// What Content OS can't see on its own (Harsh, Jan 2: Duncan asked for monthly views, followers and revenue in one place).
// Content OS reads public pages, so it missed most of Duncan's Instagram and TikTok posts (18 of 64 in November). This
// hands it his connected accounts' posts and follower history from Zernio, and his brand deal money by month from the
// same rows as the revenue dashboard. Server to server only: the caller sends CONTENTOS_KEY in a header.
import { timingSafeEqual } from 'node:crypto';
import { revenueData } from './revenue.js';
import { creatorView } from '../api/revenue.js';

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
  const [ig, tt, fol, rev] = await Promise.all([
    posts(profileId, 'instagram', from), posts(profileId, 'tiktok', from),
    z('/accounts/follower-stats', { profileId, granularity: 'daily', fromDate: from }),
    revenueData({}).then((d) => creatorView(creator, d)).then((v) => paidByMonth(v.videos)),
  ]);
  const followers = (fol.accounts || []).map((a) => ({ platform: a.platform, followers: n(a.currentFollowers), history: (fol.stats?.[a._id] || []).map((s) => ({ d: s.date, v: n(s.followers) })) }));
  const data = { creator, from, updated: now.toISOString(), posts: [...ig, ...tt], followers, revenue: rev };
  cache.set(creator, { at: Date.now(), data });
  return data;
}
