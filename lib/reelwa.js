// Reel intake over WhatsApp (Harsh, Dec 16). Pratham picks reference reels on Instagram for a creator and used to make
// each card by hand. The Instagram route (sharing to @harshhh__ai) waits on Meta's app review, so he shares the reel
// to the PM's WhatsApp chat instead: the creator's name once ("Lindsay"), then the reels. The Hooked app for
// @harshhh__ai reads each reel (caption, and the transcript through Business Discovery + Nova-3; noocap-dm
// src/reelread.ts) and the card is made at "3- Transcript" on that creator's board (lib/reelintake.js), where the daily
// script routines pick it up.
//
// The name he sent last counts for 6 hours. Reels with no name are kept for 30 minutes and he's asked who they're for.
import { reelIntake } from './reelintake.js';

export const STICKY_MS = 6 * 36e5;
const PENDING_MS = 30 * 60e3;
const READ_URL = () => process.env.INTAKE_READ_URL || 'https://noocap-dm-harsh.noocapcollab.workers.dev/intake/read';

const CREATORS = [
  ['Lindsay', /\blinds(?:a|e)y\b/i],
  ['Chris', /\bchris\b/i],
  ['Duncan', /\bduncan\b/i],
  ['Valeri', /\bvaler(?:i|ie|y)\b/i],
  ['David', /\bdavid\b/i],
  ['Suleiman', /\b(?:sul(?:e|a)?(?:i|y)?man|suliman|sully)\b/i],
  ['Milo', /\bmilo\b/i],
  ['Brad', /\bbrad\b/i],
  ['Harsh', /\bharsh\b/i],
  ['Emtech', /\bem\s?tech\b/i],
];
export const NAMES = CREATORS.map(([n]) => n);

// One creator named in the text, or null (none, or two). Pure.
export function creatorIn(text) {
  const hits = CREATORS.filter(([, re]) => re.test(String(text || '')));
  return hits.length === 1 ? hits[0][0] : null;
}

// Instagram reel/post links in a message, as clean /reel/<code>/ links, in order, without repeats. Pure.
export function reelLinks(text) {
  const out = [];
  for (const m of String(text || '').matchAll(/https?:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9._]+\/)?(reels?|p|tv)\/([A-Za-z0-9_-]+)/gi)) {
    const kind = m[1].toLowerCase() === 'p' ? 'p' : m[1].toLowerCase() === 'tv' ? 'tv' : 'reel';
    const link = `https://www.instagram.com/${kind}/${m[2]}/`;
    if (!out.includes(link)) out.push(link);
  }
  return out;
}

// A message that is only a creator's name ("Lindsay", "for chris", "valeri reels"). Pure.
export function onlyCreator(text) {
  const t = String(text || '').toLowerCase().replace(/https?:\S+/g, ' ').replace(/[^a-z ]/g, ' ')
    .replace(/\b(for|reels?|to|the|board|on|this|these|next|ones?|all|are|is|of|em)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || t.split(' ').length > 2) return null;
  return creatorIn(t);
}

// The creator in force: the last one he named within 6 hours. Pure.
export function stickyCreator(messages, now = Date.now()) {
  const m = [...(messages || [])].reverse().find((x) => x.meta === 'reel-creator' && x.creator);
  return m && now - Date.parse(m.at || 0) < STICKY_MS ? m.creator : null;
}

// Reels waiting for a name (asked about in the last 30 minutes, not handled since). Pure.
// Harsh, Dec 17: shares sent seconds apart are read as overlapping bursts, so two runs got the same link at once. One
// filled an NA slot and the other answered "Already on Suleiman's board" for that same reel, and two runs that picked
// the same slot wrote both transcripts into one card. A run now claims its links in the chat before the slow download;
// a link counts only for the run whose claim is first. These two are pure.
const CLAIM_MS = 15 * 60e3;
export function takenLinks(messages, now = Date.now(), creator = null, { claimsOnly = false } = {}) {
  const list = messages || [];
  const mine = (x) => !creator || !x.creator || x.creator === creator;
  const recent = (x, ms) => now - Date.parse(x.at || 0) < ms;
  const done = list.filter((x) => x.meta === 'reel-done' && mine(x) && recent(x, 6 * 36e5));
  // A claim is in flight until a reel-done for its links comes after it
  const finished = (c) => done.some((d) => Date.parse(d.at || 0) >= Date.parse(c.at || 0) && (d.links || []).some((l) => (c.links || []).includes(l)));
  const inflight = list.filter((x) => x.meta === 'reel-claim' && mine(x) && recent(x, CLAIM_MS) && !finished(x));
  return new Set([...(claimsOnly ? [] : done), ...inflight].flatMap((x) => x.links || []));
}
export function claimOwner(messages, link, now = Date.now(), creator = null) {
  const c = (messages || []).filter((x) => x.meta === 'reel-claim' && (!creator || !x.creator || x.creator === creator) && (x.links || []).includes(link) && now - Date.parse(x.at || 0) < CLAIM_MS)
    .sort((a, b) => Date.parse(a.at || 0) - Date.parse(b.at || 0) || String(a.claim).localeCompare(String(b.claim)));
  return c[0]?.claim || null;
}

export function waitingReels(messages, now = Date.now()) {
  const list = [...(messages || [])];
  const i = list.map((x) => x.meta).lastIndexOf('reel-ask');
  if (i < 0) return [];
  const ask = list[i];
  if (now - Date.parse(ask.at || 0) > PENDING_MS) return [];
  if (list.slice(i + 1).some((x) => x.meta === 'reel-creator' || x.meta === 'reel-done')) return [];
  return ask.reels || [];
}

// The caption straight from the reel page's og:title, as a link preview sees it: the fallback when the reel reader
// gives none (Dec 16: the first WhatsApp test made a card titled "REFERENCE REEL"). Pure parser + fetch.
export function captionFromPage(html) {
  const m = String(html || '').match(/<meta[^>]+property="og:title"[^>]+content="([^"]*)"/i);
  if (!m) return null;
  const t = m[1].replace(/&quot;/g, '"').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, '&').replace(/&#39;/g, "'");
  const q = t.match(/on Instagram:\s*"([\s\S]*)"?$/);
  return q ? q[1].replace(/"$/, '').trim() || null : null;
}
async function captionDirect(link, f) {
  try {
    const r = await f(link, { headers: { 'user-agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)' } });
    return r.ok ? captionFromPage(await r.text()) : null;
  } catch { return null; }
}

export async function readReel(link, f = fetch) {
  const r = await readReelOnce(link, f);
  if (r.why) console.log(`reel read ${link}: ${r.why}`);
  if (!r.caption) r.caption = await captionDirect(link, f);
  return r;
}

async function readReelOnce(link, f) {
  const key = String(process.env.INTAKE_READ_KEY || '').trim();
  if (!key) return { caption: null, transcript: null, why: 'INTAKE_READ_KEY is not set in Vercel' };
  try {
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 120000);
    const r = await f(READ_URL(), { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', 'x-intake-key': key }, body: JSON.stringify({ link }) });
    clearTimeout(tm);
    const b = await r.json().catch(() => ({}));
    if (!r.ok) return { caption: null, transcript: null, why: `the reel reader answered ${r.status}` };
    return { caption: b.caption || null, transcript: b.transcript || null, owner: b.owner || null, media: b.media || null, why: b.why || '' };
  } catch (e) {
    return { caption: null, transcript: null, why: String(e.message || e).slice(0, 120) };
  }
}

// Makes the cards and returns the reply lines. `make` and `read` are swappable for tests.
const slotDay = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export async function addReels(creator, links, from, { read = readReel, make = reelIntake } = {}) {
  const lines = [];
  for (const link of links) {
    const r = await read(link);
    let res;
    try {
      // What the post really is, from the downloader (Harsh, Dec 17: reels shared as /p/ links were filed as carousels)
      const kind = r.media === 'video' || r.transcript ? 'reel' : ['carousel', 'image'].includes(r.media) ? 'carousel' : null;
      res = await make({ creator, link, caption: r.caption, transcript: r.transcript, from, kind });
    } catch (e) {
      res = { ok: false, error: String(e.message || e) };
    }
    if (!res.ok) lines.push(`❌ Couldn't add ${link} to ${creator}'s board: ${String(res.error || 'unknown error').slice(0, 160)}`);
    // Filled minutes ago by another run of the same burst: that run already said so
    else if (res.duplicate && res.recent) continue;
    else if (res.duplicate) lines.push(`↩️ Already on ${creator}'s board: "${res.title}"`);
    else {
      const what = res.kind === 'carousel' ? 'carousel' : 'reel';
      const where = res.slot ? `filled ${creator}'s NA ${what} slot${res.slot === 'undated' ? '' : ` for ${slotDay(res.slot)}`}` : `added to ${creator}'s board as a new ${what}${res.newDay ? ` for ${slotDay(res.newDay)} (this week's NA ${what} slots are all filled)` : ' card (no NA slot was open)'}`;
      const tr = (what === 'carousel' ? '' : r.transcript ? ' with the transcript' : ` (no transcript: ${r.why || "the video couldn't be read"}, so it needs one by hand)`) + (res.guessed ? ` ⚠️ I couldn't open the post to check whether it's a reel or a carousel, so I guessed ${what}: change the Type if that's wrong` : '');
      const nt = res.noType ? ` ⚠️ ${creator}'s board has no ${what === 'carousel' ? 'CAROUSEL' : 'PERSONAL'} type, so I left Type empty` : '';
      lines.push(`✅ ${where[0].toUpperCase()}${where.slice(1)}: "${res.title}"${tr}${nt}`);
    }
  }
  return lines;
}
