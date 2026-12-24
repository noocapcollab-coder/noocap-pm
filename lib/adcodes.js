// Ad code collector (Harsh, Dec 24). Brands ask for the ad codes of a live sponsored video. Only the creator can make
// them, and the PM has no line to creators, so each one went Harsh -> creator -> Harsh -> email by hand, and codes sent
// that way were never saved: the hold on the posted-links email could not clear itself.
//   1. A sponsored video is live and the brand's codes are missing: Harsh gets one WhatsApp with a text to forward. It
//      holds a private link (codes.html) where the creator pastes the codes, and any post links still missing.
//   2. Codes can also come back through WhatsApp (a swipe-reply), or be seen in an email a person sent by hand.
//   3. Everything there: the codes ride in the invoice email when one is about to go, else in the posted-links email.
//      Fixed wording, codes word for word, no AI.
//   4. A brand that asked for a delete-and-repost (KooKo x Valeri, Dec 24): old links and codes are worthless, so the
//      links email and the invoice wait and the creator is asked for the new ones.
import crypto from 'node:crypto';
import { notion } from './notion.js';

export const PLATFORMS = [
  { name: 'Instagram', ask: /\b(?:instagram|insta|ig)\b/i, url: /^https?:\/\/(?:www\.)?instagram\.com\/\S+/i },
  { name: 'TikTok', ask: /\b(?:tik ?tok|tt)\b/i, url: /^https?:\/\/(?:[\w-]+\.)?tiktok\.com\/\S+/i },
  { name: 'YouTube', ask: /\b(?:youtube|yt|shorts?)\b/i, url: /^https?:\/\/(?:(?:www|m)\.)?(?:youtube\.com|youtu\.be)\/\S+/i },
  { name: 'Facebook', ask: /\b(?:facebook|fb)\b/i, url: /^https?:\/\/(?:(?:www|m|web)\.)?(?:facebook\.com|fb\.watch)\/\S+/i },
];
const CODE = /\b(?:ads?|spark|partnership|boost(?:ing)?)[\s-]*codes?\b/i;
const NOT_AN_ASK = /\b(?:thank|thanks|received|got (?:the|your)|works?|worked|confirmed)\b/i;
const day = (x) => String(x || '').slice(0, 10);

// ---------- what the thread says ----------
// "📨 2026-12-21 · brand ("creators" <..>) · subject\nbody" -> { date, ours, body }
export function entries(lines = []) {
  return lines.map((l) => {
    const s = String(l).replace(/<br\s*\/?>/gi, '\n'); const nl = s.indexOf('\n');
    const head = nl < 0 ? s : s.slice(0, nl);
    const m = head.match(/^📨\s*(\d{4}-\d{2}-\d{2})\s*·\s*([^·]*)/);
    return m ? { date: m[1], ours: /^(?:us \(NOOCAP\)|.*'s team)/i.test(m[2].trim()), body: nl < 0 ? '' : s.slice(nl + 1) } : null;
  }).filter(Boolean);
}
const sentences = (t) => String(t || '').split(/(?<=[.!?;])\s+|\n+/).map((x) => x.trim()).filter(Boolean);

// A code itself: "adcode-Q9jT...", "#gk1hw...", a Google Ads share link, or a long mixed token. Never a post link or a file.
export function codeTokens(text = '') {
  const out = [];
  for (const raw of String(text || '').split(/[\s,<>"']+/)) {
    const t = raw.replace(/^[(\[]+|[)\].;]+$/g, '').replace(/^(?:instagram|tiktok|youtube|facebook|ig|tt|yt|fb|code)[:=]+/i, '');
    if (/^https?:\/\//i.test(t)) { if (/ads\.google\.com\/\S*shared_code=/i.test(t)) out.push(t); continue; }
    if (/^#[A-Za-z0-9+/=_-]{20,}$/.test(t) || /^ad-?code-\S{8,}$/i.test(t)) { out.push(t); continue; }
    if (/^[A-Za-z0-9+/=_-]{20,}$/.test(t) && /\d/.test(t) && /[a-z]/.test(t) && /[A-Z]/.test(t)) out.push(t);
  }
  return [...new Set(out)];
}

// What the brand still waits for, from its own emails. null when it never asked, or our newer email carried a code.
// { platforms: ['Instagram'] ([] = it named none), days, date }
export function codeAsk(list = [], since = '') {
  let at = -1, platforms = [], days = null, date = '';
  list.forEach((e, i) => {
    if (e.ours) return;
    for (const s of sentences(e.body)) {
      if (!CODE.test(s) || NOT_AN_ASK.test(s)) continue;
      const named = PLATFORMS.filter((p) => p.ask.test(s)).map((p) => p.name);
      if (at !== i) platforms = named.length ? named : platforms; else platforms = [...new Set([...platforms, ...named])];
      at = i; date = e.date;
    }
  });
  if (at < 0) return null;
  if (list.some((e, i) => i > at && e.ours && (!since || e.date > since) && codeTokens(e.body).length)) return null;
  for (const e of list) for (const m of e.body.matchAll(/\b(\d{1,3})[\s-]*days?\s+(?:paid\s+)?(?:ads?|spark|partnership)\b/gi)) days = Number(m[1]);
  // A platform we told the brand we can't give codes for is not asked for (Luma x Duncan: no YouTube ad rights)
  const refused = PLATFORMS.filter((p) => list.some((e) => e.ours && sentences(e.body).some((s) => p.ask.test(s) && /\b(?:cannot|can't|can’t|unable|won't|not able)\b/i.test(s) && /\bads?\b/i.test(s)))).map((p) => p.name);
  // "Once the Reel is live, share your ad code": the ask is about a post that was still to come when they wrote
  const future = /\b(?:once|after|when)\b[^.\n]{0,40}\b(?:live|post(?:ed)?|publish(?:ed)?)\b/i.test(list[at].body);
  return { platforms: platforms.filter((p) => !refused.includes(p)), days, date, future };
}

// The brand asked to delete and post again, and the new links have not come in. Date of that ask, or ''. From the deal alone.
export function repostAsked(memory = '') {
  const m = String(memory || '').replace(/<br\s*\/?>/gi, '\n');
  let date = '';
  for (const l of m.split('\n')) {
    const h = l.match(/^\s*(\d{4}-\d{2}-\d{2})\s+brand\b(.*)$/i);
    if (h && /\bre-?post|\bre-?publish|\b(?:delete|take down)\b[^.]*\b(?:video|post|reel)\b/i.test(h[2])) date = h[1];
  }
  return date;
}
export function repostPending(deal = {}, now = Date.now()) {
  const date = repostAsked(deal.memory);
  if (!date || now - Date.parse(date) > 14 * 864e5) return '';
  return deal.repostedDate && day(deal.repostedDate) >= date ? '' : date;
}

// ---------- what we hold ----------
// "Instagram: code" lines -> { Instagram: 'code' }; a code with no platform goes under Any
export function readCodes(text = '') {
  const out = {};
  for (const l of String(text || '').replace(/<br\s*\/?>/gi, '\n').split('\n')) {
    const m = l.match(/^\s*(Instagram|TikTok|YouTube|Facebook|Any)\s*:\s*(\S.*)$/i);
    if (m) out[[...PLATFORMS.map((p) => p.name), 'Any'].find((n) => n.toLowerCase() === m[1].toLowerCase())] = m[2].trim();
  }
  return out;
}
export const writeCodes = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n');
const urlsIn = (t) => String(t || '').match(/https?:\/\/[^\s<>)\]]+/g) || [];
export const postLinks = (t) => { const o = {}; for (const u of urlsIn(t)) { const p = PLATFORMS.find((x) => x.url.test(u)); if (p && !o[p.name]) o[p.name] = u; } return o; };
export const linkLines = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n');

// The platforms the deal's video goes to
export function dealPlatforms(deal = {}) {
  const t = [(deal.platforms || []).join(', '), deal.deliverables || ''].join(' ');
  const all = /\ball platforms\b/i.test(t);
  return PLATFORMS.filter((p) => all || p.ask.test(t)).map((p) => p.name);
}

// The links on the deal belong to an earlier video: they went to the brand before it asked for the next post's codes
// (Luma x Lindsay, Dec 17: the deal still held November's reel). Pure.
export const oldLinks = (deal, ask) => !!(ask?.future && deal.linksSent && day(ask.date) > day(deal.linksSent));

// Everything still missing for one deal. `ask` is codeAsk(), `owedLinks` the link platforms the brand asked for. Pure.
export function missingFor(deal, ask, owedLinks = []) {
  const repost = repostPending(deal);
  const links = repost || oldLinks(deal, ask) ? {} : postLinks(deal.postedLinks);
  const have = repost ? {} : readCodes(deal.adCodes);
  // No post link on file at all (Fotor x Duncan, Runway x Chris): the links are asked for with the codes
  const none = !!ask && !Object.keys(links).length && (!deal.linksSent || oldLinks(deal, ask));
  const wantLinks = [...new Set([...owedLinks, ...(repost || (none && !owedLinks.length) ? dealPlatforms(deal) : [])])];
  const n = Object.keys(have).length;
  const codes = !ask ? [] : ask.platforms.length ? (have.Any && ask.platforms.length === 1 ? [] : ask.platforms.filter((p) => !have[p])) : n ? [] : ['Any'];
  return { repost, old: oldLinks(deal, ask), codes, links: wantLinks.filter((p) => !links[p]), days: ask?.days || null };
}

// Codes pasted in a WhatsApp message, put under the platform named just before them. Pure.
export function parseCodes(text = '', wanted = []) {
  const out = {}; let cur = '';
  for (const line of String(text || '').split('\n')) {
    const toks = codeTokens(line);
    let rest = line; for (const t of toks) rest = rest.replace(t, ' ');
    const named = PLATFORMS.find((p) => p.ask.test(rest));
    if (named) cur = named.name;
    for (const t of toks) {
      const left = wanted.filter((w) => w !== 'Any' && !out[w]);
      const p = /ads\.google\.com/i.test(t) ? 'YouTube' : cur && !out[cur] ? cur : t.startsWith('#') ? 'TikTok' : /^ad-?code-/i.test(t) && left.includes('Instagram') ? 'Instagram' : left.length === 1 ? left[0] : 'Any';
      if (!out[p]) out[p] = t;
    }
  }
  return out;
}

// ---------- the creator's private link ----------
const BASE = () => process.env.PM_BASE_URL || 'https://noocap-pm.vercel.app';
const bare = (id) => String(id || '').replace(/-/g, '').toLowerCase();
function sign(id) {
  const key = process.env.PM_HOOK_SECRET || '';
  return key.length < 16 ? '' : crypto.createHmac('sha256', key).update(`adcodes:${bare(id)}`).digest('hex').slice(0, 32);
}
export function codesLink(dealId) { const k = sign(dealId); return k ? `${BASE()}/codes.html?d=${bare(dealId)}&k=${k}` : ''; }
export function linkValid(d, k) {
  const want = sign(d); const got = String(k || '');
  return /^[0-9a-f]{32}$/.test(String(d || '')) && !!want && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

// ---------- the messages ----------
const listed = (xs) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
const codeWords = (codes) => codes.includes('Any') ? 'the ad codes' : `the ad code${codes.length > 1 ? 's' : ''} for ${listed(codes)}`;
export function needWords(miss) {
  return listed([miss.links.length ? `the ${miss.repost ? 'new ' : ''}post link${miss.links.length > 1 ? 's' : ''} (${listed(miss.links)})` : '', miss.codes.length ? codeWords(miss.codes) : ''].filter(Boolean));
}
export function forwardText(deal, miss, link) {
  const first = String(deal.creator || '').split(' ')[0];
  const start = miss.repost ? `${deal.brand} asked us to delete the video and post it again. Once the new one is up, they need` : Object.keys(postLinks(deal.postedLinks)).length && !miss.old ? `your ${deal.brand} video is live and they need` : `once your ${deal.brand} video is up, they need`;
  return `Hi ${first}, ${start} ${needWords(miss)}. You can paste everything here, and it shows where to find each one: ${link}`;
}
export function askText(deal, miss, round = 1) {
  const head = miss.repost ? `🔁 *${deal.brand} × ${deal.creator}*: the brand wants the video deleted and posted again. The links email and the invoice wait for the new post.` : `📎 *${deal.brand} × ${deal.creator}* is marked posted, and the brand is waiting for *${needWords(miss)}*.`;
  return `${head}${round > 1 ? `\nReminder ${round - 1}: nothing has come in yet.` : ''}\n\nForward the next message to ${deal.creator}. When it's filled in, I send it to the brand. You can also swipe-reply here with the codes.`;
}
export function emailBody(deal, { links = '', codes = '', name = '' }) {
  const intro = links ? `The video is live. Here are the post links:\n${links}\n\nAnd here are the ad codes:\n${codes}` : `Here are the ad codes for the video:\n${codes}`;
  return `Hi ${name || 'there'},\n\n${intro}\n\nPlease let us know if you need anything else.\n\nBest,\n${deal.creator}'s Team`;
}
const codeLines = (o) => Object.entries(o).map(([k, v]) => (k === 'Any' ? v : `${k}: ${v}`)).join('\n');

// ---------- saving ----------
const rt = (s) => ({ rich_text: s ? String(s).match(/[\s\S]{1,1900}/g).map((c) => ({ type: 'text', text: { content: c } })) : [] });
const today = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
export async function saveFor(deal, { codes = {}, links = {} } = {}, old = false) {
  const repost = repostPending(deal);
  const props = {};
  const allCodes = { ...(repost ? {} : readCodes(deal.adCodes)), ...codes };
  if (Object.keys(codes).length) { deal.adCodes = writeCodes(allCodes); props['Ad Codes'] = rt(deal.adCodes); props['Ad Codes Sent Date'] = { date: null }; deal.adCodesSent = null; }
  if (Object.keys(links).length) {
    deal.postedLinks = linkLines({ ...(repost || old ? {} : postLinks(deal.postedLinks)), ...links }); props['Posted Links'] = rt(deal.postedLinks);
    if (repost || old) { props['Links Sent Date'] = { date: null }; deal.linksSent = null; }
    if (repost) { props['Reposted Date'] = { date: { start: today() } }; deal.repostedDate = today(); if (!Object.keys(codes).length) { props['Ad Codes'] = rt(''); deal.adCodes = ''; } }
  }
  if (Object.keys(props).length) await notion('PATCH', `/pages/${deal.id}`, { properties: props });
}

// ---------- reading one deal ----------
export async function stateOf(deal) {
  const { pageLines } = await import('./memory.js');
  const { owedText, missingAskedLinks } = await import('./linksask.js');
  const list = entries(await pageLines(deal.id));
  let ask = codeAsk(list, repostAsked(deal.memory));
  const open = missingAskedLinks(owedText(deal.memory, deal.nextAction), '');
  // A long brand email is cut in the saved thread, so its ask can sit only in the deal record (Fotor x Duncan, Dec 15)
  if (!ask && open.includes('ad codes') && !list.some((e) => e.ours && codeTokens(e.body).length)) ask = { platforms: [], days: null, date: day(deal.lastBrand) };
  const held = Object.values(readCodes(deal.adCodes));
  const sent = held.length > 0 && list.some((e) => e.ours && held.some((c) => e.body.includes(c)));
  const owed = open.filter((x) => / link$/.test(x)).map((x) => x.replace(/ link$/, ''));
  const lastBrand = [...list].reverse().find((e) => !e.ours);
  const name = (String(lastBrand?.body || '').match(/(?:best|regards|thanks|cheers|sincerely)[^\n]{0,20}\n+\s*([A-Z][a-z]{2,14})\b/i) || [])[1] || '';
  return { ask, miss: missingFor(deal, ask, ask ? owed : repostPending(deal) ? owed : []), name, sent };
}
const collectable = (d) => d && !d.paused && d.channel !== 'WhatsApp' && ['Posted', 'Invoiced'].includes(d.stage) && d.brandEmail;
export const mayNeedCodes = (d) => collectable(d) && !!(CODE.test(`${d.memory}\n${d.nextAction}`) || repostPending(d) || (d.adCodes && !d.adCodesSent));

// Everything is here: into the invoice email when one is about to go, else its own email
export async function deliver(deal, name = '') {
  const codes = readCodes(deal.adCodes);
  if (!Object.keys(codes).length || deal.adCodesSent) return '';
  const lines = codeLines(codes);
  const { autoSendDue, readInvoices } = await import('./invoicing.js');
  const { invoiceCarriesLinks } = await import('./heartbeat.js');
  if (autoSendDue(deal, readInvoices(deal.stripeInvoices)) || (!deal.linksSent && await invoiceCarriesLinks(deal))) {
    const first = Object.values(codes)[0];
    if (!String(deal.sendWithInvoice || '').includes(first)) {
      deal.sendWithInvoice = [String(deal.sendWithInvoice || '').trim(), `Here are the ad codes:\n${lines}`].filter(Boolean).join('\n\n');
      await notion('PATCH', `/pages/${deal.id}`, { properties: { 'Send With Invoice': rt(deal.sendWithInvoice) } });
    }
    return 'in the invoice email';
  }
  const { createDraft } = await import('./outbox.js');
  const links = deal.linksSent ? '' : linkLines(postLinks(deal.postedLinks));
  const r = await createDraft({ kind: 'Posted links', deal, subject: deal.threadSubject || `${deal.brand} x ${deal.creator}`, body: emailBody(deal, { links, codes: lines, name }), video: deal.linkedVideo, sameAs: Object.values(codes)[0], why: `${deal.creator} gave the ad codes ${deal.brand} asked for. [template:ad_codes]` });
  return r.skipped ? '' : 'emailed to the brand';
}

// Saved from the page or WhatsApp: what is still missing, and off it goes when nothing is
export async function received(deal, got) {
  await saveFor(deal, got, (await stateOf(deal)).miss.old);
  const { miss, name } = await stateOf(deal);
  if (miss.links.length || miss.codes.length) return { miss, sent: '' };
  return { miss, sent: await deliver(deal, name) };
}

// A queued ask is rebuilt when the chat opens, hours later: what is missing then, or null when nothing is any more
export const isCodesAsk = (m) => !!(m?.infoAsk?.codes || /Forward the next message to /.test(m?.content || ''));
export async function refreshAsk(dealId) {
  const { openDeals } = await import('./briefs.js');
  const deal = (await openDeals({ withClosed: true })).find((d) => bare(d.id) === bare(dealId));
  if (!deal || deal.paused || ['Paid', 'Lost'].includes(deal.stage)) return null;
  const { ask, miss } = await stateOf(deal);
  if ((!ask && !miss.repost) || (!miss.links.length && !miss.codes.length)) return null;
  return { text: askText(deal, miss), forward: forwardText(deal, miss, codesLink(deal.id)), codes: miss.codes.length ? miss.codes : ['Any'] };
}

// ---------- the sweep (the 'after' run, every 10 minutes) ----------
const ROUNDS = [0, 1, 2, 4, 7]; // days after the first ask
export function askRound(rows = [], now = Date.now()) {
  if (!rows.length) return 1;
  if (rows.length >= ROUNDS.length) return 0;
  const times = rows.map((r) => Date.parse(r.created_time)).sort((a, b) => a - b);
  return now - times[0] >= ROUNDS[rows.length] * 864e5 - 36e5 && now - times[times.length - 1] > 20 * 36e5 ? rows.length + 1 : 0;
}
export async function sweepAdCodes(deals, { late = () => false, hour = new Date(Date.now() + 5.5 * 36e5).getUTCHours() } = {}) {
  const did = []; let asked = 0;
  const { DS } = await import('./tools.js');
  for (const deal of deals.filter(mayNeedCodes)) {
    if (late()) break;
    try {
      const { ask, miss, name, sent } = await stateOf(deal);
      const who = `${deal.brand} × ${deal.creator}`;
      if (!miss.links.length && !miss.codes.length) {
        if (deal.adCodes && !deal.adCodesSent) {
          // The thread already has our email with these codes in it: sent, whoever sent it
          if (sent) { await notion('PATCH', `/pages/${deal.id}`, { properties: { 'Ad Codes Sent Date': { date: { start: today() } } } }); continue; }
          const how = await deliver(deal, name); if (how) did.push(`${who}: ad codes ${how}`);
        }
        continue;
      }
      if (!ask && !miss.repost) continue;
      if (hour < 10 || hour >= 21 || asked >= 4) continue; // never flood the chat
      if (Date.now() - Date.parse(miss.repost || ask.date || 0) > 21 * 864e5) continue; // an old ask is not chased out of the blue
      const link = codesLink(deal.id); if (!link) continue;
      const key = `Ad codes ask: ${bare(deal.id)}${miss.repost ? ` repost ${miss.repost}` : ''}`;
      const rows = (await notion('POST', `/data_sources/${DS.agentLog}/query`, { page_size: 10, filter: { property: 'Event', title: { equals: key } } })).results || [];
      const round = askRound(rows);
      if (!round) continue;
      const { claimOnce } = await import('./briefs.js');
      if (!(await claimOnce(key, 12, `${who} · ${needWords(miss)}`))) continue;
      const W = await import('./whatsapp.js');
      await W.askForInfo({ dealId: deal.id, brand: deal.brand, creator: deal.creator, need: needWords(miss), codes: miss.codes.length ? miss.codes : ['Any'], message: askText(deal, miss, round), forward: forwardText(deal, miss, link), threadId: deal.threadId || '', messageRfc: deal.messageRfc || '', subject: deal.threadSubject || '', brandEmail: deal.brandEmail || '', theirMessage: `(asked ${ask?.date || miss.repost}) ${needWords(miss)}` });
      asked++;
      did.push(`${who}: asked for ${needWords(miss)}${round > 1 ? ` (reminder ${round - 1})` : ''}`);
    } catch (e) { did.push(`${deal.brand}: ad codes check failed, ${String(e.message).slice(0, 100)}`); }
  }
  return did;
}
