// A brand card counts as Posted only when every platform in the deal has its live link (Harsh, Dec 24: Fotor x Duncan's
// card was set to 12- Posted after Instagram alone, so nobody noticed TikTok and YouTube were never posted, and Zoey's
// two emails went unanswered for eight days).
// When a card is moved to Posted, the PM looks for the missing links itself: on the card, then in the creator's own feeds
// through Zernio. Found ones are saved on the deal. The deal does not move to Posted (so no links email and no invoice)
// until they are all there. Still missing after WAIT_H hours, the card goes back to 10- To Post, once, and Harsh is told
// which platforms are missing. If a person sets it to Posted again after that, their word stands.
import { notion, plain } from './notion.js';
import { DS } from './tools.js';
import { discord, log } from './briefs.js';
import { platformChecks, cardLinks, isLivePostUrl } from './invoicing.js';
import { owedText, missingAskedLinks } from './linksask.js';
import { mentionsBrand } from './postedlinks.js';

export const WAIT_H = 2; // Zernio's copy of a creator's feed can be an hour or so behind
export const MARK = 'Not posted everywhere yet';
const NAMES = ['Instagram', 'TikTok', 'YouTube', 'Facebook'];
const URL_OF = { Instagram: /instagram\.com\//i, TikTok: /tiktok\.com\//i, YouTube: /youtube\.com\/|youtu\.be\//i, Facebook: /facebook\.com\/|fb\.watch\//i };

// Pure. The platforms this post still needs a live link for: what the deal names, what the brand asked links for, and
// the card's Post On only when the deal names no platform at all.
export function missingPlatforms(deal = {}, links = '', postOn = []) {
  const live = String(links || '').split(/\s+/).filter(isLivePostUrl).join('\n');
  const checks = platformChecks({ deliverables: deal.deliverables, postedLinks: live });
  const out = new Set(checks.filter((c) => !c.ok).map((c) => NAMES.find((n) => `link-${n.toLowerCase()}` === c.k)).filter(Boolean));
  for (const m of missingAskedLinks(owedText(deal.memory, deal.nextAction), live)) { const n = NAMES.find((x) => m === `${x} link`); if (n) out.add(n); }
  if (!checks.length) for (const n of NAMES) if ((postOn || []).some((p) => new RegExp(n, 'i').test(p)) && !URL_OF[n].test(live)) out.add(n);
  return NAMES.filter((n) => out.has(n));
}

// Pure. One post per missing platform naming the brand, from 2 days before the post date on. Two posts on one platform
// are never guessed between.
export function pickPosts(posts = [], { brand, since, missing = [] }) {
  const found = [], unclear = [];
  for (const n of missing) {
    const hits = [...new Set(posts.filter((p) => URL_OF[n].test(p.url || '') && Date.parse(p.at) >= since && !p.trial && mentionsBrand(p.text, brand)).map((p) => p.url))];
    if (hits.length === 1) found.push(hits[0]); else if (hits.length > 1) unclear.push(...hits);
  }
  return { found, unclear };
}

// Pure. rows: this card's earlier "Posted check" entries [{ event, at }]
export function gateStep({ missing = [], rows = [], now = Date.now() }) {
  if (!missing.length) return 'pass';
  if (rows.some((r) => /sent back/i.test(r.event))) return 'pass'; // a person set it to Posted again: their word stands
  const start = rows.filter((r) => /started/i.test(r.event)).map((r) => Date.parse(r.at)).filter(Boolean).sort((a, b) => a - b)[0];
  if (!start) return 'start';
  return now - start >= WAIT_H * 36e5 ? 'back' : 'wait';
}

const PROFILE = { 'David Iya': 'David', Suleiman: 'Suliman' };
export async function creatorPosts(creator, fromDate) {
  const key = process.env.ZERNIO_API_KEY || process.env.Zernio_key || process.env.ZERNIO_KEY;
  if (!key) return [];
  const z = async (path) => { const r = await fetch(`https://zernio.com/api/v1${path}`, { headers: { Authorization: `Bearer ${key}` } }); if (!r.ok) throw new Error(`Zernio ${path.split('?')[0]} ${r.status}`); return r.json(); };
  const want = [creator, PROFILE[creator]].filter(Boolean).map((x) => String(x).toLowerCase());
  const prof = ((await z('/profiles')).profiles || []).find((p) => want.includes(String(p.name || '').trim().toLowerCase()));
  if (!prof) return []; // not connected: the links have to be pasted on the card
  const j = await z(`/analytics?profileId=${prof._id}&fromDate=${fromDate}&limit=40&view=summary`);
  return (j.posts || []).map((p) => ({ url: p.platformPostUrl || p.platforms?.[0]?.platformPostUrl || '', text: `${p.title || ''} ${p.content || ''}`, at: p.publishedAt, trial: (p.platforms || []).some((x) => x.isTrialReel) || /trial/i.test(String(p.mediaProductType || '')) }));
}

async function setStatus(cardId, name) {
  const page = await notion('GET', `/pages/${cardId}`);
  const k = Object.keys(page.properties || {}).find((x) => x.toLowerCase() === 'status');
  if (k) await notion('PATCH', `/pages/${cardId}`, { properties: { [k]: { [page.properties[k].type === 'status' ? 'status' : 'select']: { name } } } });
}
const rt = (s) => ({ rich_text: s ? [{ type: 'text', text: { content: String(s).slice(0, 1900) } }] : [] });

// Every link we can find for this post; new ones are saved on the deal. Returns what is still missing.
export async function gatherLinks(deal, video) {
  const page = await notion('GET', `/pages/${video.id}`);
  const postOn = (page.properties?.['Post On']?.multi_select || []).map((o) => o.name);
  const have = new Set(String(deal.postedLinks || '').split(/\s+/).filter(isLivePostUrl));
  const before = have.size;
  for (const u of `${video.postedUrl || ''}\n${await cardLinks(video.url)}`.split(/\s+/)) if (isLivePostUrl(u)) have.add(u);
  let missing = missingPlatforms(deal, [...have].join('\n'), postOn), unclear = [];
  if (missing.length) {
    const since = (Date.parse(video.postDate || '') || Date.now() - 8 * 864e5) - 2 * 864e5;
    const got = pickPosts(await creatorPosts(deal.creator, new Date(since).toISOString().slice(0, 10)), { brand: deal.brand, since, missing });
    got.found.forEach((u) => have.add(u)); unclear = got.unclear;
    missing = missingPlatforms(deal, [...have].join('\n'), postOn);
  }
  if (have.size > before) { deal.postedLinks = [...have].join('\n'); await notion('PATCH', `/pages/${deal.id}`, { properties: { 'Posted Links': rt(deal.postedLinks) } }); }
  return { missing, unclear };
}

const checksFor = async (videoId) => ((await notion('POST', `/data_sources/${DS.agentLog}/query`, { page_size: 20, filter: { and: [{ property: 'Event', title: { starts_with: 'Posted check' } }, { property: 'Details', rich_text: { contains: videoId } }] } })).results || [])
  .map((r) => ({ event: plain(r.properties?.Event) || '', at: r.created_time }));
const note = (deal, video, what, missing) => log({ event: `Posted check ${what}: ${deal.brand} × ${deal.creator}`, outcome: what === 'sent back' ? 'Alert' : 'Changed', email: { messageId: '' }, deal, details: `${video.id} missing: ${missing.join(', ')}`, area: 'Brand deals', creator: deal.creator });

// Called before a deal moves to Posted. True: go ahead. False: not yet (the card may have gone back to 10- To Post).
export async function postedGate(deal, video) {
  const { missing, unclear } = await gatherLinks(deal, video);
  const step = gateStep({ missing, rows: missing.length ? await checksFor(video.id) : [] });
  if (step === 'pass') return true;
  if (step === 'start') await note(deal, video, 'started', missing);
  if (step === 'back') {
    // the record first: without it the card could be sent back again and again
    await note(deal, video, 'sent back', missing);
    await setStatus(video.id, '10- To Post');
    video.num = 10; video.status = '10- To Post';
    deal.nextAction = `${MARK}: no live ${missing.join(' or ')} link`;
    await notion('PATCH', `/pages/${deal.id}`, { properties: { 'Next Action': rt(deal.nextAction) } });
    await discord(`↩️ **${deal.brand} × ${deal.creator} is not posted everywhere yet**\n• No live link for: ${missing.join(', ')}\n• The card is back at 10- To Post, and the brand gets no links email or invoice yet${unclear.length ? `\n• I found more than one possible post and didn't pick: ${unclear.join(' ')}` : ''}\n• Already live? Paste the link on the card. Platform not needed? Set the card to 12- Posted again and I'll accept it\n→ ${video.url}`, 'pm').catch(() => {});
  }
  return false;
}

// A card this gate sent back (or found half posted) goes to 12- Posted by itself once the last link turns up
export async function finishPosting(deal, video) {
  if (!String(deal.nextAction || '').startsWith(MARK) || !(video.num === 10 || video.num === 11)) return false;
  if ((await gatherLinks(deal, video)).missing.length) return false;
  await setStatus(video.id, '12- Posted');
  video.num = 12; video.status = '12- Posted'; deal.nextAction = '';
  await notion('PATCH', `/pages/${deal.id}`, { properties: { 'Next Action': rt('') } });
  return true;
}
