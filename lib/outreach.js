// Outreach (Harsh, Nov 12): pitch a creator to the brands that reached out to OTHER creators (the Brand Pool).
// Harsh presses Start for a creator; the PM queues the right brands and sends one email at a time from the outreach
// inbox (harshkoli201@gmail.com, through the n8n "Outreach · Gmail" workflow), at least 5 minutes apart, inside a
// sending window, under a daily cap. Replies are read from that inbox and shown on the Outreach tab as they are:
// no AI reads them (no API spend).
//   Campaigns  one row per creator: template, follow-ups, Running/Paused/Off          (OUTREACH CAMPAIGNS)
//   Queue      one row per brand pitched for a creator, with its status and thread     (OUTREACH QUEUE)
import { notion, queryAll, plain } from './notion.js';
import { buildMime } from './mime.js';
import { POOL_DS, poolKey } from './brandpool.js';

export const CAMPAIGNS_DS = '27aa4a6d-fb50-4414-b6ac-130dc7cf98d9';
export const QUEUE_DS = '6ffdb8a2-9cf0-4070-bc3a-a8825f684be4';
export const TEMPLATE_PAGE = '40c508e99dda803c94a1c7b14dc80127'; // BRAND OUTREACH TEMPLATES (Harsh's default template)
export const FROM = 'Harsh Koli <harshkoli201@gmail.com>';
export const CREATORS = ['Brad', 'Chris', 'Lindsay', 'Valeri', 'Duncan', 'Emtech', 'Dmytro', 'David Iya', 'Nicole', 'AI Learns'];

// Settings (Vercel env can change them without a deploy)
export const SETTINGS = {
  dailyCap: Number(process.env.OUTREACH_DAILY || 30),
  gapMin: Math.max(5, Number(process.env.OUTREACH_GAP_MIN || 5)),
  // sending window in UTC, Monday to Friday: 14:00 to 22:00 UTC = 7:30pm to 3:30am IST = 9am to 5pm New York
  windowUtc: String(process.env.OUTREACH_WINDOW_UTC || '14-22'),
  weekdaysOnly: process.env.OUTREACH_WEEKENDS !== 'on',
  // Harsh, Nov 26: follow up every 3 days with no reply, 5 follow-ups, never on a US weekend
  followUpDays: Number(process.env.OUTREACH_FU_DAYS || 3),
  followUps: Number(process.env.OUTREACH_FU_COUNT || 5),
  lastSeenDays: Number(process.env.OUTREACH_LAST_SEEN_DAYS || 180),
  repitchDays: Number(process.env.OUTREACH_REPITCH_DAYS || 60),
  queueBatch: 40,
  // Harsh, Nov 12: no opt-out line in the email (a "stop" reply is still honoured)
  optOut: process.env.OUTREACH_OPTOUT || '',
};

const rt = (s) => [{ type: 'text', text: { content: String(s ?? '').slice(0, 1990) } }];
const rtLong = (s) => { const t = String(s ?? ''); const out = []; for (let i = 0; i < t.length && out.length < 50; i += 1990) out.push({ type: 'text', text: { content: t.slice(i, i + 1990) } }); return out; };
const lc = (s) => String(s ?? '').toLowerCase().trim();
const day = (d) => new Date(d).toISOString().slice(0, 10);
const addr = (s) => lc((String(s || '').match(/[\w.+'-]+@[\w-]+(?:\.[\w-]+)+/) || [])[0] || '');
const brandKey = (s) => lc(s).replace(/\(.*?\)/g, ' ').replace(/\.(ai|io|so|app|com|co|dev|net)\b/g, '').replace(/\b(ai|app|inc|ltd|llc|hq|the|team)\b/g, '').replace(/[^a-z0-9]+/g, '');

// ---------- the email itself ----------
// The template uses [creator] / {creator}, [followers] / {followers} / "X+", {brand}, and "he/his/him" for the creator
export function render(template, { creator, followers, pronoun = 'he', brand = '' }) {
  const P = { he: ['he', 'his', 'him'], she: ['she', 'her', 'her'], they: ['they', 'their', 'them'] }[pronoun] || ['he', 'his', 'him'];
  const cap = (w, like) => (/^[A-Z]/.test(like) ? w[0].toUpperCase() + w.slice(1) : w);
  let t = String(template || '')
    .replace(/\[\s*creator\s*\]|\{\s*creator\s*\}/gi, creator)
    .replace(/\[\s*brand\s*\]|\{\s*brand\s*\}/gi, brand || 'your brand')
    .replace(/\[\s*followers\s*\]|\{\s*followers\s*\}/gi, followers || '')
    .replace(/\bX\+(?=\s*followers)/g, followers ? `${String(followers).replace(/\+$/, '')}+` : '')
    .replace(/\(\s*\+?\s*followers\)/gi, '') // "( followers)" left when no follower count is set
    .replace(/\(\s*\)/g, '');
  if (pronoun !== 'he') t = t.replace(/\b(he|his|him)\b/gi, (m) => cap(P[{ he: 0, his: 1, him: 2 }[m.toLowerCase()]], m)).replace(/\bthey is\b/gi, 'they are').replace(/\bthey was\b/gi, 'they were');
  return t.replace(/<\/?b>/gi, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/ {2,}/g, ' ').trim();
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function toHtml(text) {
  return String(text).split(/\n{2,}/).map((p) => `<p style="margin:0 0 12px">${esc(p).replace(/\n/g, '<br>').replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1">$1</a>')}</p>`).join('');
}

// Each creator's Instagram, added to the first email (Harsh, Nov 12). A creator not listed simply gets no link line.
export const INSTAGRAM = {
  Valeri: 'https://www.instagram.com/valeridoesai/',
  Lindsay: 'https://www.instagram.com/lindsay.ai/',
  Chris: 'https://www.instagram.com/thechriscordero/',
  Duncan: 'https://www.instagram.com/duncanrogoff/',
};
// "You can see Valeri's content here:" + the link on its own line, just before the sign-off ("Thanks"); no full stop after it
export function withInstagram(text, creator) {
  const link = INSTAGRAM[creator];
  if (!link || String(text).includes(link)) return text;
  const line = `You can see ${creator}'s content here:\n${link}`;
  const parts = String(text).split(/\n{2,}/);
  const last = parts[parts.length - 1];
  if (parts.length > 1 && /^(thanks|thank you|best|cheers|regards|warm regards)\b/i.test(last.trim())) parts.splice(parts.length - 1, 0, line);
  else parts.push(line);
  return parts.join('\n\n');
}

export function buildEmail(c, row, kind) {
  const brand = row.brand || '';
  const vars = { creator: c.creator, followers: c.followers, pronoun: c.pronoun, brand };
  const subject = render(c.subject || '{creator} x {brand} Collaboration Opportunity', vars);
  const body = kind === 'first' ? withInstagram(render(c.body, vars), c.creator) : render(followUpText(c, fuNum(kind)), vars);
  const text = [body, kind === 'first' && SETTINGS.optOut && !/\bstop\b/i.test(body) ? SETTINGS.optOut : ''].filter(Boolean).join('\n\n');
  return { subject: kind === 'first' ? subject : `Re: ${subject}`, text, html: toHtml(text) };
}

// ---------- campaigns ----------
export const defaultPronoun = (creator) => (['Lindsay', 'Valeri', 'Nicole'].includes(creator) ? 'she' : 'he');
function readCampaign(p) {
  const g = (n) => plain(p.properties?.[n]);
  return { id: p.id, creator: g('Creator'), status: g('Status') || 'Off', subject: g('Subject') || '', body: g('Body') || '', followUp1: g('Follow-up 1') || '', followUp2: g('Follow-up 2') || '', followUps: [1, 2, 3, 4, 5].map((n) => g(`Follow-up ${n}`) || ''), followers: g('Followers') || '', pronoun: g('Pronoun') || defaultPronoun(g('Creator')), started: g('Started') || '' };
}

// Harsh's template (BRAND OUTREACH TEMPLATES, Nov 12). The Notion page sits outside NOOCAP MASTER SYSTEM, where the
// PM's Notion access doesn't reach, so this copy is what is used when the page can't be read.
export const DEFAULT_TEMPLATE = `Hi,

I’m Harsh, and I manage [creator] (X+ followers) and other creators in the AI and tech space.

I’ve noticed you’ve been ramping up your influencer campaigns recently. Since [creator] is a dedicated AI Creator producing content specifically around AI tools and workflows, he would be a natural fit for your current push.

Since his audience is already looking for tools like yours, I’d love to see if there is any potential collaboration opportunity here.

Thanks`;
// The fixed follow-ups used when a campaign has no text of its own in its Follow-up N column (edit them there in Notion)
export const DEFAULT_FOLLOWUPS = [
  `Hi,\n\nJust following up on my note about [creator] in case it got buried. I think [creator] would be a strong fit for {brand}, and I'd be happy to share his rates and a few recent videos if that helps.\n\nThanks`,
  `Hi,\n\nCircling back on this one. If you have any campaigns planned for the coming weeks, I'd love to see where [creator] could fit in, so let me know if it makes sense to chat.\n\nThanks`,
  `Hi,\n\nI know inboxes get busy, so I wanted to bring this back to the top. [creator]'s audience is mostly people actively trying new AI tools, which is why I keep thinking {brand} would land well with them.\n\nThanks`,
  `Hi,\n\nQuick one: is someone else on your team handling creator partnerships right now? If so, I'd really appreciate it if you could point me to the right person.\n\nThanks`,
  `Hi,\n\nThis will be my last note on this for now. If the timing isn't right, no worries at all, and if anything changes on your side I'd be glad to put together a proposal for [creator] and {brand}.\n\nThanks`,
];
// kind 'first' or 'fu1'..'fu5'; the queue status after it goes out
export const fuNum = (kind) => Number(String(kind || '').replace(/^fu/, '')) || 0;
export const sentStatus = (kind) => (kind === 'first' ? 'Sent' : `Follow-up ${fuNum(kind)} sent`);
// how many follow-ups a row has had, from its status
export const fuDone = (status) => (status === 'Sent' ? 0 : Number((String(status).match(/^Follow-up (\d+) sent$/) || [])[1] || -1));
export const followUpText = (c, n) => String(c.followUps?.[n - 1] || '').trim() || DEFAULT_FOLLOWUPS[n - 1] || '';

let templateCache = null;
export async function defaultTemplate() {
  if (templateCache && Date.now() - templateCache.at < 10 * 60e3) return templateCache.text;
  const r = await notion('GET', `/blocks/${TEMPLATE_PAGE}/children?page_size=100`).catch(() => ({ results: [] }));
  const text = (r.results || []).map((b) => (b[b.type]?.rich_text || []).map((t) => t.plain_text).join('')).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  templateCache = { at: Date.now(), text: text || DEFAULT_TEMPLATE };
  return templateCache.text;
}

export async function campaigns() {
  const rows = (await queryAll(CAMPAIGNS_DS, undefined, { useCache: false })).map(readCampaign);
  const tpl = await defaultTemplate();
  return CREATORS.map((creator) => rows.find((r) => lc(r.creator) === lc(creator)) || { id: null, creator, status: 'Off', subject: '', body: '', followUp1: '', followUp2: '', followUps: [], followers: '', pronoun: defaultPronoun(creator) })
    .map((c) => ({ ...c, body: c.body || tpl, usesDefault: !c.body }));
}

export async function saveCampaign(creator, f) {
  if (!CREATORS.includes(creator)) throw new Error('Unknown creator');
  const props = {};
  if ('subject' in f) props.Subject = { rich_text: rt(f.subject) };
  if ('body' in f) props.Body = { rich_text: rtLong(f.body) };
  if ('followUp1' in f) props['Follow-up 1'] = { rich_text: rtLong(f.followUp1) };
  if ('followUp2' in f) props['Follow-up 2'] = { rich_text: rtLong(f.followUp2) };
  for (const n of [3, 4, 5]) if (`followUp${n}` in f) props[`Follow-up ${n}`] = { rich_text: rtLong(f[`followUp${n}`]) };
  if ('followers' in f) props.Followers = { rich_text: rt(f.followers) };
  if ('pronoun' in f && ['he', 'she', 'they'].includes(f.pronoun)) props.Pronoun = { select: { name: f.pronoun } };
  if ('status' in f) props.Status = { select: { name: f.status } };
  if (f.status === 'Running') props.Started = { date: { start: new Date().toISOString() } };
  const have = (await queryAll(CAMPAIGNS_DS, undefined, { useCache: false })).find((p) => lc(plain(p.properties?.Creator)) === lc(creator));
  if (have) await notion('PATCH', `/pages/${have.id}`, { properties: props });
  else await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: CAMPAIGNS_DS }, properties: { Creator: { title: rt(creator) }, Pronoun: { select: { name: defaultPronoun(creator) } }, ...props } });
  return { ok: true };
}

// ---------- who gets pitched ----------
function readQueue(p) {
  const g = (n) => plain(p.properties?.[n]);
  return { id: p.id, brand: g('Brand'), creator: g('Creator'), to: g('To'), status: g('Status') || 'Queued', poolKey: g('Pool Key'), subject: g('Subject') || '', body: g('Body') || '', followupsText: g('Follow-ups Text') || '', sentAt: g('Sent At'), lastSentAt: g('Last Sent At'), threadId: g('Thread ID'), messageId: g('Message ID'), reply: g('Reply'), error: g('Error'), draft: g('Reply Draft') || '', draftKind: g('Draft Kind') || '', draftPrice: g('Draft Price') || null, draftWhy: g('Draft Why') || '', lastReplyId: g('Last Reply ID') || '', agreed: g('Agreed USD') || null, created: p.created_time };
}
export async function queue() { return (await queryAll(QUEUE_DS, undefined, { useCache: false })).map(readQueue); }

// "growmaxvalue.com (agency)" -> "Growmaxvalue", "Higgsfield.AI" stays: what a person would write in a subject line
export function displayBrand(name) {
  let b = String(name || '').replace(/\s*\((agency|brand|unknown)\)\s*/gi, ' ').trim();
  if (/^[\w-]+(\.[\w-]+)+$/.test(b) && !/\.(ai|io|so|app)$/i.test(b)) b = b.split('.')[0].replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return b || 'your brand';
}

// Addresses that can't take a pitch (Harsh, Nov 26: zoldakgaulden@gmail.com and 11 more bounced, and every bounce hurts
// the outreach inbox's standing with Gmail). Send-only addresses from cold-email tools (hello@send.brand.ai,
// rohit@solarisstudiojoin.com style look-alike domains) and an address that bounced once are never pitched again.
export const SEND_ONLY = /@(?:send|mail|mailer|em\d*|email|outreach|bounce|mg|news|newsletter|reply|noreply|no-reply)\.[\w-]+\.[a-z]{2,}$|^(?:no-?reply|donotreply|notifications?|mailer-daemon)@|@[\w-]*(?:join|getin|tryit|outreach|prospect)[\w-]*\.(?:co|com|io|net)$/i;
export function unsendable(to, rows = []) {
  const a = addr(to);
  if (!a) return 'no email address';
  if (SEND_ONLY.test(a)) return 'a send-only or cold-email-tool address';
  if (rows.some((r) => r.status === 'Bounced' && addr(r.to) === a)) return 'this address bounced before';
  return '';
}
// The domain has to take email at all (no mail server = a sure bounce). Free mail can't be checked this way.
async function domainTakesMail(to) {
  const dom = addr(to).split('@')[1];
  if (!dom || /^(gmail|googlemail|outlook|hotmail|yahoo|icloud)\./.test(dom)) return true;
  try { const dns = await import('node:dns/promises'); const mx = await dns.resolveMx(dom); return mx.length > 0; }
  catch (e) { return !/ENOTFOUND|ENODATA|NXDOMAIN/i.test(String(e.code || e.message)); }
}

// The brands a creator would be pitched to, best first. Pure: the pool rows, the queue and open deals are passed in.
export function pickBrands(creator, poolRows, queued, openDeals, { now = Date.now() } = {}) {
  const already = new Set(queued.filter((q) => q.creator === creator).map((q) => q.poolKey));
  const live = openDeals.filter((d) => d.creator && lc(d.creator) !== lc(creator) && !['Paid', 'Lost'].includes(d.stage));
  const busy = new Set(live.map((d) => brandKey(d.brand)).filter(Boolean));
  // an agency on a live deal is matched by its email domain too (growmaxvalue.com runs CapCut for Chris and Lindsay)
  const busyKeys = new Set(live.flatMap((d) => [d.brandEmail, ...String(d.threadCc || '').split(/[,\s]+/)]).map((a) => poolKey(a)).filter(Boolean));
  const out = [];
  for (const p of poolRows) {
    const g = (n) => plain(p.properties?.[n]);
    const key = g('Key') || '';
    const to = String(g('Contact Emails') || '').split(/[,\s]+/).map(addr).find((a) => a && poolKey(a));
    const ms = (n) => String(g(n) || '').split(', ').filter(Boolean);
    const approached = ms('Approached');
    const worked = ms('Worked With');
    const pitchedFor = ms('Pitched For');
    const lastSeen = g('Last Seen');
    const lastPitched = g('Last Pitched');
    let why = '';
    if (g('Do Not Contact')) why = 'Do Not Contact';
    else if (g('Offer Type') !== 'Paid offer') why = 'not a paid offer';
    // only brands we actually quoted or did a deal with (Harsh, Nov 12), never one that only sent an offer
    else if (!(worked.length || String(g('Campaigns') || '').trim() || /· deal,|lead, (waiting on brand|negotiating|needs approval|locked|won)\b/i.test(String(g('Reach-outs') || '')))) why = 'never quoted or closed';
    else if (!to) why = 'no email address';
    else if (unsendable(to, queued)) why = unsendable(to, queued);
    else if (approached.includes(creator) || worked.includes(creator)) why = `already talks to ${creator}`;
    else if (!lastSeen || now - Date.parse(lastSeen) > SETTINGS.lastSeenDays * 864e5) why = 'not seen in 6 months';
    else if (pitchedFor.includes(creator) && lastPitched && now - Date.parse(lastPitched) < SETTINGS.repitchDays * 864e5) why = `pitched for ${creator} recently`;
    else if (already.has(key)) why = 'already in the queue';
    else if (busy.has(brandKey(g('Brand'))) || busyKeys.has(key) || busyKeys.has(poolKey(to))) why = 'working with another creator right now';
    if (why) continue;
    out.push({ poolId: p.id, poolKey: key, brand: displayBrand(g('Brand')), to, budget: Number(g('Top Budget USD')) || 0, lastSeen, contact: g('Contact Name') || '' });
  }
  return out.sort((a, b) => b.budget - a.budget || String(b.lastSeen).localeCompare(String(a.lastSeen)));
}

async function candidates(creator) {
  const [pool, q, deals] = await Promise.all([
    queryAll(POOL_DS, undefined, { useCache: false }),
    queue(),
    import('./briefs.js').then((m) => m.openDeals()).catch(() => []),
  ]);
  return pickBrands(creator, pool, q, deals);
}

export async function preview(creator) {
  const list = await candidates(creator);
  const c = (await campaigns()).find((x) => x.creator === creator);
  const sample = list[0] ? buildEmail(c, list[0], 'first') : buildEmail(c, { brand: 'Example Brand' }, 'first');
  return { creator, count: list.length, brands: list.slice(0, 100).map((b) => ({ brand: b.brand, to: b.to, budget: b.budget || null })), sample: { to: list[0]?.to || '', subject: sample.subject, text: sample.text }, settings: SETTINGS };
}

// Queue the next batch of brands for a creator (topped up as the queue empties, so Notion writes stay small)
async function fillQueue(creator, n = SETTINGS.queueBatch) {
  const list = (await candidates(creator)).slice(0, n);
  for (const b of list) {
    await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: QUEUE_DS }, properties: {
      Brand: { title: rt(b.brand) }, Creator: { select: { name: creator } }, To: { email: b.to }, 'First Name': { rich_text: rt(b.contact.split(/\s+/)[0] || '') },
      Status: { select: { name: 'Queued' } }, 'Pool Key': { rich_text: rt(b.poolKey) },
    } });
  }
  return list.length;
}

export async function start(creator) {
  const c = (await campaigns()).find((x) => x.creator === creator);
  if (!c?.body?.trim()) throw new Error('Add the email template first');
  // no follower count set: "(X+ followers)" is simply left out of the email
  await saveCampaign(creator, { status: 'Running', ...(c.usesDefault ? { body: c.body } : {}) });
  const q = await queue();
  const waiting = q.filter((r) => r.creator === creator && r.status === 'Queued').length;
  const added = waiting >= 10 ? 0 : await fillQueue(creator);
  return { ok: true, queued: waiting + added };
}

export const pause = (creator) => saveCampaign(creator, { status: 'Paused' });
export async function stop(creator) {
  await saveCampaign(creator, { status: 'Off' });
  // brands not emailed yet leave the queue (Skipped), so a later Start picks them fresh
  for (const r of (await queue()).filter((x) => x.creator === creator && x.status === 'Queued')) await notion('PATCH', `/pages/${r.id}`, { properties: { Status: { select: { name: 'Skipped' } } } });
  return { ok: true };
}

// ---------- sending ----------
export function inWindow(now = new Date()) {
  const [a, b] = SETTINGS.windowUtc.split('-').map(Number);
  const h = now.getUTCHours() + now.getUTCMinutes() / 60;
  // Weekends are judged on US time (New York), so nothing lands on a US Saturday or Sunday (Harsh, Nov 26)
  const wd = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' })).getDay();
  if (SETTINGS.weekdaysOnly && (wd === 0 || wd === 6)) return false;
  return a <= b ? h >= a && h < b : h >= a || h < b;
}

async function gmail(body) {
  const hook = process.env.N8N_OUTREACH_WEBHOOK || 'https://n8n-production-cd10f.up.railway.app/webhook/outreach-gmail';
  const r = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hook-secret': process.env.PM_HOOK_SECRET || '' }, body: JSON.stringify(body), signal: AbortSignal.timeout(45000) });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = { ok: false, error: t.slice(0, 200) || `HTTP ${r.status}` }; }
  if (!r.ok && j.ok !== false) j = { ok: false, error: j.message || `HTTP ${r.status}` };
  return j;
}

async function sendOne(c, row, kind) {
  const e = buildEmail(c, row, kind);
  const raw = buildMime({ from: FROM, to: row.to, subject: e.subject, text: e.text, html: e.html, ...(kind !== 'first' && row.messageId ? { inReplyTo: row.messageId } : {}) });
  const msgId = (Buffer.from(raw, 'base64url').toString('utf8').match(/^Message-ID:\s*(<[^>]+>)/mi) || [])[1] || '';
  const res = await gmail({ action: 'send', raw, ...(kind !== 'first' && row.threadId ? { threadId: row.threadId } : {}) });
  const nowIso = new Date().toISOString();
  if (!res.ok) {
    // The inbox not connected / n8n down is not this brand's fault: the brand stays in line and the error shows on the tab
    const ours = /credential|auth|unauthori[sz]ed|forbidden|401|403|404|5\d\d|webhook|x-hook-secret|not registered|ECONN|timeout|aborted/i.test(String(res.error || ''));
    await notion('PATCH', `/pages/${row.id}`, { properties: { ...(ours ? {} : { Status: { select: { name: 'Failed' } }, 'Last Sent At': { date: { start: nowIso } } }), Error: { rich_text: rt(`${nowIso.slice(0, 16)} ${res.error || 'send failed'}`) } } });
    return { ok: false, error: res.error, held: ours };
  }
  const status = sentStatus(kind);
  await notion('PATCH', `/pages/${row.id}`, { properties: {
    Status: { select: { name: status } }, 'Last Sent At': { date: { start: nowIso } }, Error: { rich_text: [] },
    ...(kind === 'first' ? { 'Sent At': { date: { start: nowIso } }, 'Thread ID': { rich_text: rt(res.threadId || '') }, 'Message ID': { rich_text: rt(msgId) }, Subject: { rich_text: rt(e.subject) }, Body: { rich_text: rtLong(e.text) } }
      : { 'Follow-ups Text': { rich_text: rtLong(`${String(row.followupsText || '').trim()}\n\n--- Follow-up ${fuNum(kind)} · ${nowIso.slice(0, 16).replace('T', ' ')} UTC ---\n${e.text}`.trim()) } }),
  } });
  if (kind === 'first') await markPitched(row).catch(() => {});
  return { ok: true, kind, brand: row.brand, creator: row.creator };
}

async function markPitched(row) {
  const r = await notion('POST', `/data_sources/${POOL_DS}/query`, { page_size: 1, filter: { property: 'Key', rich_text: { equals: row.poolKey } } });
  const p = r.results?.[0];
  if (!p) return;
  const have = (p.properties?.['Pitched For']?.multi_select || []).map((o) => ({ name: o.name }));
  if (!have.some((o) => o.name === row.creator)) have.push({ name: row.creator });
  await notion('PATCH', `/pages/${p.id}`, { properties: { 'Pitched For': { multi_select: have }, 'Last Pitched': { date: { start: day(Date.now()) } } } });
}

// What goes next: a follow-up that is due, else the next queued brand of the running creator emailed longest ago
// What counts against the daily cap: first pitches and follow-ups. An answer to a brand that wrote to us doesn't
// (Dec 31: ten answers used ten of the day's 30 sends, so only five new pitches went out). Pure.
export function pitchesOn(rows, today) {
  return rows.filter((r) => r.status !== 'Failed' && ((r.sentAt && day(r.sentAt) === today)
    || (r.lastSentAt && day(r.lastSentAt) === today && !['Negotiating', 'Closed'].includes(r.status)))).length;
}
export function nextUp(cs, rows, now = Date.now()) {
  const running = new Map(cs.filter((c) => c.status === 'Running').map((c) => [c.creator, c]));
  const t = (s) => Date.parse(s || 0) || 0;
  // No reply 3 days after our last email: the next follow-up, up to 5 (a reply, bounce or opt-out changes the status and stops it)
  const due = rows.filter((r) => {
    if (!running.has(r.creator)) return false;
    const n = fuDone(r.status);
    return n >= 0 && n < SETTINGS.followUps && followUpText(running.get(r.creator), n + 1) && now - t(r.lastSentAt) >= SETTINGS.followUpDays * 864e5;
  }).sort((a, b) => t(a.lastSentAt) - t(b.lastSentAt));
  // Half the daily cap is kept for first pitches (Harsh, Dec 7: David's 40 brands sat queued while Duncan's and Valeri's
  // follow-ups used all 30 sends a day). Once today's follow-ups reach half the cap, a queued first pitch goes before them.
  const today = new Date(now).toISOString().slice(0, 10);
  const fuToday = rows.filter((r) => /^Follow-up \d+ sent$/.test(r.status || '') && r.lastSentAt && new Date(t(r.lastSentAt)).toISOString().slice(0, 10) === today).length;
  const fuFull = fuToday >= Math.ceil(SETTINGS.dailyCap / 2);
  const firstFor = (cr) => rows.filter((x) => x.creator === cr && x.status === 'Queued').sort((a, b) => t(a.created) - t(b.created))[0];
  const lastBy = (cr) => Math.max(0, ...rows.filter((r) => r.creator === cr && r.lastSentAt).map((r) => t(r.lastSentAt)));
  const order = [...running.keys()].sort((a, b) => lastBy(a) - lastBy(b));
  if (due[0] && fuFull) {
    for (const cr of order) { const r = firstFor(cr); if (r) return { row: r, c: running.get(cr), kind: 'first' }; }
  }
  if (due[0]) return { row: due[0], c: running.get(due[0].creator), kind: `fu${fuDone(due[0].status) + 1}` };
  for (const cr of order) {
    const r = rows.filter((x) => x.creator === cr && x.status === 'Queued').sort((a, b) => t(a.created) - t(b.created))[0];
    if (r) return { row: r, c: running.get(cr), kind: 'first' };
  }
  return null;
}

export async function tick({ force = false } = {}) {
  const now = new Date();
  const [cs, rows] = await Promise.all([campaigns(), queue()]);
  const out = { sent: null, replies: null, why: '' };
  // replies first (every run with anything out, cheap: one inbox read)
  if (rows.some((r) => r.threadId)) out.replies = await checkReplies(rows).catch((e) => ({ error: e.message }));
  // A brand answered: read the thread and send our reply (lib/outreachreply.js, Dec 31)
  if (out.replies?.newest?.size) out.drafts = await (await import('./outreachreply.js')).draftReplies(gmail, rows, out.replies.newest, { mail: { gmail, buildMime, toHtml, from: FROM } }).catch((e) => ({ error: e.message }));
  if (out.replies?.newest) delete out.replies.newest;
  if (!cs.some((c) => c.status === 'Running')) { out.why = 'no creator running'; return out; }
  if (!force && !inWindow(now)) { out.why = 'outside the sending window'; return out; }
  const today = day(now);
  const sentToday = pitchesOn(rows, today);
  if (sentToday >= SETTINGS.dailyCap) { out.why = `daily cap reached (${sentToday})`; return out; }
  const last = Math.max(0, ...rows.map((r) => Date.parse(r.lastSentAt || 0) || 0));
  if (now - last < (SETTINGS.gapMin - 0.5) * 60e3) { out.why = 'waiting for the 5-minute gap'; return out; }
  // keep each running creator's queue topped up
  for (const c of cs.filter((x) => x.status === 'Running')) {
    const waiting = rows.filter((r) => r.creator === c.creator && r.status === 'Queued').length;
    if (waiting < 5) { const n = await fillQueue(c.creator, 20).catch(() => 0); if (n) return { ...out, why: `queued ${n} more for ${c.creator}` }; }
  }
  const next = nextUp(cs, rows, now.getTime());
  if (!next) { out.why = 'nothing left to send'; return out; }
  if (next.kind === 'first') {
    // Too many bounces lately: hold new pitches so the inbox doesn't get marked as spam (above 5% of the last 14 days)
    const recent = rows.filter((r) => r.sentAt && now - Date.parse(r.sentAt) < 14 * 864e5);
    const bounced = recent.filter((r) => r.status === 'Bounced').length;
    if (recent.length >= 20 && bounced / recent.length > 0.05) { out.why = `new pitches held: ${bounced} of ${recent.length} bounced in 14 days`; return out; }
    const bad = unsendable(next.row.to, rows) || (!(await domainTakesMail(next.row.to)) ? 'the domain has no mail server' : '');
    if (bad) {
      await notion('PATCH', `/pages/${next.row.id}`, { properties: { Status: { select: { name: 'Skipped' } }, Error: { rich_text: rt(`Not sent: ${bad}`) } } });
      return { ...out, why: `skipped ${next.row.brand}: ${bad}` };
    }
  }
  out.sent = await sendOne(next.c, next.row, next.kind);
  return out;
}

// ---------- replies ----------
const OPT_OUT = /\b(stop|unsubscribe|remove me|take me off|not interested|no thanks|no thank you|not a fit|pass on this)\b/i;
const BOUNCE = /mailer-daemon|postmaster|mail delivery (subsystem|failed)/i;
export async function checkReplies(rows) {
  const res = await gmail({ action: 'inbox', q: 'in:inbox -from:me newer_than:4d' });
  if (!res.ok) throw new Error(res.error || 'inbox read failed');
  const byThread = new Map(rows.filter((r) => r.threadId).map((r) => [r.threadId, r]));
  let n = 0;
  const newest = new Map(); // thread -> its newest brand message; older ones in the same thread are already handled
  for (const m of [...(res.messages || [])].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))) {
    if (newest.has(m.threadId)) continue;
    if (!BOUNCE.test(m.from)) newest.set(m.threadId, m.id);
    let r = byThread.get(m.threadId);
    if (!r && BOUNCE.test(m.from)) r = rows.find((x) => x.to && String(m.snippet).toLowerCase().includes(x.to));
    if (!r || ['Replied', 'Interested', 'Negotiating', 'Not interested', 'Bounced'].includes(r.status) && String(r.reply || '').includes(String(m.snippet).slice(0, 60))) continue;
    if (['Not interested', 'Closed'].includes(r.status)) continue; // Harsh already sorted it, or noocapcollab has it
    const bounced = BOUNCE.test(m.from);
    const out = !bounced && OPT_OUT.test(m.snippet);
    const status = bounced ? 'Bounced' : out ? 'Not interested' : ['Interested', 'Negotiating'].includes(r.status) ? r.status : 'Replied';
    await notion('PATCH', `/pages/${r.id}`, { properties: { Status: { select: { name: status } }, Reply: { rich_text: rt(`${m.date || ''} · ${m.from || ''}\n${m.subject || ''}\n${m.snippet || ''}`) } } });
    if (out) await doNotContact(r.poolKey).catch(() => {});
    // A bounced address is dead for every creator: no other creator's pitch goes to it (Solaris Studio bounced for
    // Valeri on Nov 20 and again for Duncan on Nov 25)
    if (bounced) {
      await doNotContact(r.poolKey).catch(() => {});
      for (const x of rows.filter((y) => y.id !== r.id && y.status === 'Queued' && addr(y.to) === addr(r.to))) await notion('PATCH', `/pages/${x.id}`, { properties: { Status: { select: { name: 'Skipped' } }, Error: { rich_text: rt('Not sent: this address bounced for another creator') } } }).catch(() => {});
    }
    r.status = status; n++;
  }
  return { checked: (res.messages || []).length, updated: n, newest };
}

async function doNotContact(key) {
  if (!key) return;
  const r = await notion('POST', `/data_sources/${POOL_DS}/query`, { page_size: 1, filter: { property: 'Key', rich_text: { equals: key } } });
  if (r.results?.[0]) await notion('PATCH', `/pages/${r.results[0].id}`, { properties: { 'Do Not Contact': { checkbox: true } } });
}

// Harsh sorting a reply on the tab
export async function setRowStatus(id, status) {
  if (!['Interested', 'Not interested', 'Replied', 'Skipped', 'Queued'].includes(status)) throw new Error('Unknown status');
  await notion('PATCH', `/pages/${id}`, { properties: { Status: { select: { name: status } } } });
  if (status === 'Not interested') { const p = await notion('GET', `/pages/${id}`); await doNotContact(plain(p.properties?.['Pool Key'])).catch(() => {}); }
  return { ok: true };
}

// The reply drafts on the tab: send exactly what Harsh sees, write it again, or drop it
async function rowById(id) { if (!id) throw new Error('No row'); const p = await notion('GET', `/pages/${id}`); if (String(p.parent?.data_source_id || '').replace(/-/g, '') !== QUEUE_DS.replace(/-/g, '')) throw new Error('Not an outreach row'); return readQueue(p); }
export async function replySend(id, body) {
  const R = await import('./outreachreply.js');
  return R.sendReply({ gmail, buildMime, toHtml, from: FROM }, await rowById(id), body);
}
export async function replyRedraft(id) { const R = await import('./outreachreply.js'); return R.draftFor(gmail, await rowById(id), { force: true }); }
// Older replies nobody answered: drafts only, a few at a time, so they can be read before they go out
export async function replyDrafts(ids) {
  const R = await import('./outreachreply.js');
  return { ok: true, drafts: await Promise.all(ids.slice(0, 6).map(async (id) => { try { const row = await rowById(id); const o = await R.draftFor(gmail, row, { force: true }); delete o.next; return { id, brand: row.brand, creator: row.creator, ...o }; } catch (e) { return { id, error: String(e.message || e).slice(0, 200) }; } })) };
}
export async function replySkip(id) {
  await rowById(id);
  await notion('PATCH', `/pages/${id}`, { properties: { 'Reply Draft': { rich_text: [] }, 'Draft Kind': { rich_text: [] }, 'Draft Why': { rich_text: rt('Skipped by you') } } });
  return { ok: true };
}

export async function testSend(creator, to) {
  const a = addr(to);
  if (!a) throw new Error('Enter an email address for the test');
  const c = (await campaigns()).find((x) => x.creator === creator);
  const e = buildEmail(c, { brand: 'Example Brand' }, 'first');
  const raw = buildMime({ from: FROM, to: a, subject: `[TEST] ${e.subject}`, text: e.text, html: e.html });
  const res = await gmail({ action: 'send', raw });
  if (!res.ok) throw new Error(res.error || 'Test send failed');
  return { ok: true };
}

// ---------- the tab ----------
export async function overview() {
  const [cs, rows] = await Promise.all([campaigns(), queue()]);
  const today = day(Date.now());
  const stats = Object.fromEntries(cs.map((c) => {
    const mine = rows.filter((r) => r.creator === c.creator);
    const k = (re) => mine.filter((r) => re.test(r.status)).length;
    return [c.creator, { queued: k(/^Queued$/), sent: mine.filter((r) => r.sentAt).length, followedUp: k(/^Follow-up/), replied: k(/^(Replied|Interested|Negotiating|Closed|Not interested)$/), interested: k(/^(Interested|Negotiating|Closed)$/), bounced: k(/^Bounced$/), failed: k(/^Failed$/) }];
  }));
  const sentToday = pitchesOn(rows, today);
  const last = rows.map((r) => r.lastSentAt).filter(Boolean).sort().pop() || '';
  for (const r of rows) if (r.sentAt && !r.body) { const c = cs.find((x) => x.creator === r.creator); if (c) { const e = buildEmail(c, r, 'first'); r.subject = e.subject; r.body = e.text; r.rebuilt = true; } }
  const recent = rows.filter((r) => r.lastSentAt || r.reply || r.status === 'Failed').sort((a, b) => String(b.lastSentAt || b.created).localeCompare(String(a.lastSentAt || a.created))).slice(0, 150);
  const replies = rows.filter((r) => r.reply).sort((a, b) => String(b.reply).localeCompare(String(a.reply)));
  const drafts = rows.filter((r) => r.draftKind && r.lastReplyId);
  return { ok: true, drafts, settings: { ...SETTINGS, from: FROM }, inWindow: inWindow(), sentToday, lastSentAt: last, campaigns: cs, stats, recent, replies };
}
