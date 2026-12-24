// WhatsApp for the PM (official WhatsApp Cloud API). Harsh and Pratham get the "needs you" alerts, approve drafts with
// buttons, and ask the PM questions, all in their own WhatsApp chat with the PM's number.
//
// Env (Vercel):
//   WA_TOKEN          permanent access token (System User token from Meta Business settings)
//   WA_PHONE_ID       the PM number's "Phone number ID" (WhatsApp > API Setup)
//   WA_APP_SECRET     the Meta app's App Secret (checks every webhook really comes from Meta)
//   WA_VERIFY_TOKEN   any phrase you choose, typed again in Meta when connecting the webhook
//   WA_NUMBERS        who the PM talks to, e.g. "Harsh:919812345678,Pratham:919876543210" (country code, digits only)
//   WA_TEMPLATE       approved template that opens the chat when it has been quiet for 24h (default pm_needs_you)
//   WA_TEMPLATE_LANG  its language code (default en)
//   WA_QUIET          quiet hours in India time, "23-9" means nothing is pushed from 11 PM to 9 AM (default 23-9)
//   WA_MORNING        hour (India time) of the morning round-up (default 9)
//
// Cost: Meta only charges for a template (the nudge that reopens a quiet chat, about once a day each). Everything
// inside the 24 hours after you last wrote or tapped a button is free, so alerts and answers ride on that window.
import crypto from 'node:crypto';
import { notion, plain } from './notion.js';
import { CHATS_DS, saveChat } from './chats.js';

const GRAPH = () => `https://graph.facebook.com/${process.env.WA_GRAPH_VERSION || 'v23.0'}/${process.env.WA_PHONE_ID}`;
const WINDOW_MS = 23.5 * 36e5; // a little under Meta's 24 hours, to be safe
const nowIST = () => new Date(Date.now() + 5.5 * 36e5);
const todayIST = () => nowIST().toISOString().slice(0, 10);
const appUrl = () => process.env.PM_PUBLIC_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : '');

export function people() {
  return String(process.env.WA_NUMBERS || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    const [name, num] = x.includes(':') ? x.split(':') : ['', x];
    return { name: name.trim() || 'there', number: String(num).replace(/\D/g, '') };
  }).filter((p) => p.number.length >= 8);
}
export const waOn = () => !!(process.env.WA_TOKEN && process.env.WA_PHONE_ID && people().length);
export const personByNumber = (n) => people().find((p) => p.number === String(n || '').replace(/\D/g, ''));

// ---------- sending ----------
// Any message we send to someone ends their "typing…" (it is the answer, or something else they should read), except
// the slow-question note, which keeps the dots going until the real answer arrives.
async function api(payload, { keepTyping: keep = false } = {}) {
  if (!keep && payload.to && payload.type) stopTypingTo(payload.to);
  const res = await fetch(`${GRAPH()}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${String(process.env.WA_TOKEN || '').trim()}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${JSON.stringify(data.error || data).slice(0, 300)}`);
  return data;
}

// A file someone sent us (a contract PDF, an image): Meta gives a media id, then a short-lived URL that needs the token
export async function downloadMedia(mediaId) {
  const auth = { authorization: `Bearer ${String(process.env.WA_TOKEN || '').trim()}` };
  const meta = await fetch(`https://graph.facebook.com/${process.env.WA_GRAPH_VERSION || 'v23.0'}/${mediaId}`, { headers: auth }).then((r) => r.json());
  if (!meta?.url) throw new Error('WhatsApp did not give the file (it may have expired, send it again)');
  const res = await fetch(meta.url, { headers: auth });
  if (!res.ok) throw new Error(`Could not download the file from WhatsApp (${res.status})`);
  return { mimeType: meta.mime_type || res.headers.get('content-type') || 'application/octet-stream', data: Buffer.from(await res.arrayBuffer()).toString('base64') };
}

// Discord-style text -> WhatsApp: **bold** -> *bold*, [text](url) -> text: url, no Discord mentions
export function waText(s) {
  return String(s || '')
    .replace(/<@\d+>\s*/g, '')
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1: $2')
    .replace(/^#+\s*/gm, '')
    .trim();
}

export async function sendText(to, text) {
  const t = waText(text);
  let last;
  for (let i = 0; i < t.length; i += 4000) last = await api({ to, type: 'text', text: { body: t.slice(i, i + 4000), preview_url: false } });
  return last;
}

// Up to 3 reply buttons, titles of 20 characters at most, body of 1024 at most
export async function sendButtons(to, text, buttons) {
  const body = waText(text);
  return api({
    to, type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: body.length > 1024 ? body.slice(0, 1020) + '…' : body },
      action: { buttons: buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: String(b.id).slice(0, 256), title: String(b.title).slice(0, 20) } })) },
    },
  });
}

// A pick-list of up to 10 rows (WhatsApp list message): titles 24 characters, descriptions 72, button label 20
export async function sendList(to, text, button, rows, sectionTitle = 'Pick one') {
  const body = waText(text);
  return api({
    to, type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: body.length > 1024 ? body.slice(0, 1020) + '…' : body },
      action: { button: String(button).slice(0, 20), sections: [{ title: String(sectionTitle).slice(0, 24), rows: rows.slice(0, 10).map((r) => ({ id: String(r.id).slice(0, 200), title: String(r.title).slice(0, 24), ...(r.description ? { description: String(r.description).slice(0, 72) } : {}) })) }] },
    },
  });
}

// Which WhatsApp Business Account(s) the token can manage. debug_token's granular scopes come back empty for some
// System User tokens, which left ensureTemplate unable to see or create pm_needs_you, so the nudge failed with 132001
// on every run (system check Nov 6: "could not find the WhatsApp Business Account", Harsh and Pratham got no pushes).
// Fallback: the businesses the token belongs to, and the WABAs each owns or has been shared. Read-only.
export async function findWabas(fetchFn, V, token) {
  const get = (path) => fetchFn(`https://graph.facebook.com/${V}/${path}${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`).then((r) => r.json()).catch(() => ({}));
  const dbg = await get(`debug_token?input_token=${encodeURIComponent(token)}`);
  let ids = (dbg.data?.granular_scopes || []).filter((g) => /whatsapp_business_(management|messaging)/.test(g.scope)).flatMap((g) => g.target_ids || []);
  if (!ids.length) {
    const biz = await get('me/businesses?fields=id&limit=25');
    for (const b of biz.data || []) {
      for (const edge of ['owned_whatsapp_business_accounts', 'client_whatsapp_business_accounts']) {
        const r = await get(`${b.id}/${edge}?fields=id&limit=25`);
        ids.push(...(r.data || []).map((w) => w.id));
      }
    }
  }
  return [...new Set(ids.map(String).filter(Boolean))];
}

// Meta puts the WhatsApp Business Account id on every (signed) webhook, as entry.id. The token can't look it up itself, so
// pm_needs_you was never created and every alert to a quiet chat failed from Nov 6 to Dec 24. It is kept in the Agent Log.
const WABA_EVENT = 'WhatsApp business account id';
export const wabaIdsIn = (payload) => (payload?.object === 'whatsapp_business_account' ? [...new Set((payload.entry || []).map((e) => String(e?.id || '')).filter((x) => /^\d{8,20}$/.test(x) && x !== '0'))] : []);
let wabaKept = '';
async function savedWabas() {
  const r = await notion('POST', `/data_sources/${AGENT_LOG_DS}/query`, { page_size: 5, filter: { property: 'Event', title: { equals: WABA_EVENT } } }).catch(() => ({ results: [] }));
  return [...new Set((r.results || []).map((p) => (plain(p.properties?.Details) || '').match(/\d{8,20}/)?.[0]).filter(Boolean))];
}
export async function rememberWaba(payload) {
  const id = wabaIdsIn(payload)[0];
  if (!id || wabaKept === id) return;
  wabaKept = id;
  if ((await savedWabas()).includes(id)) return;
  const { log } = await import('./briefs.js');
  await log({ event: WABA_EVENT, outcome: 'Rule', email: { messageId: '' }, details: id, area: 'System', source: 'WhatsApp' });
}

// The template that reopens a chat quiet for 24 hours. Without it nothing reaches Harsh or Pratham after a quiet day,
// and everything piles up until they write. Created here if it's missing (Utility category, usually approved in minutes).
export async function ensureTemplate() {
  const token = String(process.env.WA_TOKEN || '').trim();
  if (!token) return { ok: false, why: 'no WA_TOKEN' };
  const V = process.env.WA_GRAPH_VERSION || 'v23.0';
  const name = process.env.WA_TEMPLATE || 'pm_needs_you';
  let wabas = String(process.env.WA_WABA_ID || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!wabas.length) wabas = await savedWabas();
  if (!wabas.length) wabas = await findWabas(fetch, V, token);
  if (!wabas.length) return { ok: false, why: 'could not find the WhatsApp Business Account (set WA_WABA_ID in Vercel)' };
  const auth = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  for (const waba of wabas) {
    const have = await fetch(`https://graph.facebook.com/${V}/${waba}/message_templates?name=${name}&fields=name,status,language`, { headers: auth }).then((r) => r.json()).catch(() => ({}));
    if (have.error) continue;
    const hit = (have.data || []).find((t) => t.name === name);
    if (hit) return { ok: hit.status === 'APPROVED', status: hit.status, waba };
    const res = await fetch(`https://graph.facebook.com/${V}/${waba}/message_templates`, { method: 'POST', headers: auth, body: JSON.stringify({
      name, language: process.env.WA_TEMPLATE_LANG || 'en', category: 'UTILITY',
      components: [
        { type: 'BODY', text: 'Hi {{1}}, the NOOCAP PM has {{2}} update(s) waiting for you. Tap below to see them.', example: { body_text: [['Harsh', '3']] } },
        { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Show me' }] },
      ] }) }).then((r) => r.json()).catch((e) => ({ error: { message: e.message } }));
    if (res.error) return { ok: false, why: res.error.message, waba };
    return { ok: res.status === 'APPROVED', status: res.status || 'PENDING', created: true, waba };
  }
  return { ok: false, why: 'the token cannot read the WhatsApp Business Account templates (needs whatsapp_business_management)' };
}

// Meta says "pm_needs_you does not exist in en" (132001) when the template was approved under another English code
// (en_US / en_GB): try those before giving up, remember the one that works, and if none does, make sure the template
// exists (it is created for approval when missing) instead of failing the same way on every run (system check, Nov 4)
let nudgeLang = null;
async function sendNudge(person, count) {
  const name = process.env.WA_TEMPLATE || 'pm_needs_you';
  const langs = [...new Set([nudgeLang, process.env.WA_TEMPLATE_LANG || 'en', 'en_US', 'en_GB'].filter(Boolean))];
  let last;
  for (const code of langs) {
    try {
      const r = await api({
        to: person.number, type: 'template',
        template: {
          name, language: { code },
          components: [
            { type: 'body', parameters: [{ type: 'text', text: person.name }, { type: 'text', text: String(Math.max(1, count)) }] },
            { type: 'button', sub_type: 'quick_reply', index: '0', parameters: [{ type: 'payload', payload: 'DIGEST' }] },
          ],
        },
      });
      nudgeLang = code;
      return r;
    } catch (e) {
      if (!/132001|does not exist/i.test(String(e.message))) throw e;
      last = e;
    }
  }
  // System check Nov 6 (third day of 132001 for Pratham): say what Meta reports for the template (missing, PENDING,
  // REJECTED, or which WABA could not be read) so the Agent Log names the exact step in WhatsApp Manager
  const t = await ensureTemplate().catch((e) => ({ ok: false, why: e.message }));
  if (last && t) last.message = `${last.message} | template ${name}: ${t.status || 'not found'}${t.created ? ' (just submitted to Meta for approval)' : ''}${t.why ? ` · ${t.why}` : ''}${t.waba ? ` · WABA ${t.waba}` : ''}`;
  throw last;
}

export async function markRead(messageId) {
  return api({ status: 'read', message_id: messageId, typing_indicator: { type: 'text' } }).catch(() => api({ status: 'read', message_id: messageId }).catch(() => {}));
}

// ---------- "typing…" while the PM works ----------
// Harsh, Dec 13: long silences while it was thinking. WhatsApp hides the typing dots 25 s after they were sent, and the
// PM first waits ~8 s for more messages in a burst and then may read Notion for a minute. So the dots are sent again
// every 20 s, and if nothing has gone out after 30 s one short note says it is still working (the dots carry on after
// it). Everything stops the moment any other message goes to that person, or when the message is fully handled.
export const TYPING_EVERY_MS = 20000;
export const SLOW_NOTE_MS = 30000;
export const SLOW_NOTE = 'Checking Notion, one moment…';
const typingNow = new Map(); // number -> session (one at a time: a newer message takes over)
const digits = (n) => String(n || '').replace(/\D/g, '');

export function keepTyping(to, messageId, { every = TYPING_EVERY_MS, noteAfter = SLOW_NOTE_MS, send = api, read = markRead } = {}) {
  const num = digits(to);
  typingNow.get(num)?.stop();
  let tick = null;
  let note = null;
  const s = {
    id: messageId,
    noted: false,
    stop() { clearInterval(tick); clearTimeout(note); if (typingNow.get(num) === s) typingNow.delete(num); },
  };
  typingNow.set(num, s);
  tick = setInterval(() => { read(messageId).catch(() => {}); }, every);
  note = setTimeout(async () => {
    if (typingNow.get(num) !== s) return;
    s.noted = true;
    try { await send({ to: num, type: 'text', text: { body: SLOW_NOTE, preview_url: false } }, { keepTyping: true }); } catch { /* the dots still say it */ }
    if (typingNow.get(num) === s) read(messageId).catch(() => {}); // sending the note hid the dots: show them again
  }, noteAfter);
  return s;
}
export function stopTypingTo(to) { typingNow.get(digits(to))?.stop(); }
// Only the session this message started: a newer message in the same burst may have taken over and is still working
export function endTyping(messageId) { for (const s of typingNow.values()) if (s.id === messageId) s.stop(); }
export const typingFor = (to) => typingNow.get(digits(to)) || null;

// ---------- per-person chat state (a page in PM CHATS, "WhatsApp · Harsh") ----------
const stateCache = new Map();
export async function loadState(person, { fresh = false } = {}) {
  // Reused only within one run: another run (the heartbeat, the webhook) may have written since
  const hit = stateCache.get(person.number);
  if (!fresh && hit && Date.now() - hit.t < 20000) return hit.st;
  const title = `WhatsApp · ${person.name}`;
  const r = await notion('POST', `/data_sources/${CHATS_DS}/query`, { page_size: 1, filter: { property: 'Title', title: { equals: title } } }).catch(() => ({ results: [] }));
  const p = (r.results || []).find((x) => !x.in_trash);
  let messages = [];
  if (p) { try { messages = JSON.parse((p.properties?.Data?.rich_text || []).map((t) => t.plain_text ?? t.text?.content ?? '').join('') || '[]'); } catch { messages = []; } }
  const st = { person, chatId: p?.id || null, messages };
  stateCache.set(person.number, { st, t: Date.now() });
  return st;
}
export async function saveState(st) {
  if (!st.chatId) {
    // First message: create the page with a fixed title so it's found again next time
    const page = await notion('POST', '/pages', {
      parent: { type: 'data_source_id', data_source_id: CHATS_DS },
      properties: { Title: { title: [{ type: 'text', text: { content: `WhatsApp · ${st.person.name}` } }] }, Channel: { select: { name: 'WhatsApp' } } },
    });
    st.chatId = page.id;
  }
  // Two runs (a new message and a button tap seconds later) each load the chat, add their part and save: the later save
  // used to wipe the other's messages. The Higgsfield × Chris offer (Nov 16) was sent, then lost, so the tap on
  // "File · WhatsApp" said "no longer waiting". Merge with what is saved now before writing.
  try { st.messages = mergeMessages(st.messages, (await loadState(st.person, { fresh: true })).messages); } catch { /* save what we have */ }
  stateCache.set(st.person.number, { st, t: Date.now() });
  st.chatId = await saveChat({ chatId: st.chatId, channel: 'whatsapp', messages: st.messages });
  return st;
}

const msgKey = (m) => m.wa || m.wid || `${m.role}|${m.meta || ''}|${m.at || ''}|${String(m.content || '').slice(0, 80)}`;
// The key a message had before flushPending sent it (system check, Nov 17): sending changes meta, at and wid, so
// the merge no longer recognised the saved 'pending' copy as the same message, kept it, and every 10-minute run
// sent the same six asks and contract alerts again (03:37, 03:47, 03:57 UTC to Harsh and Pratham).
export const pendingKey = (m) => `${m.role}|${m.meta || ''}|${m.at || ''}|${String(m.content || '').slice(0, 80)}`;
// Ours wins for messages in both (it may have just resolved one); a message only the saved copy has is kept, and a
// "resolved" mark from either side is kept so a done offer never comes back
export function mergeMessages(ours, saved) {
  const byKey = new Map(saved.map((m) => [msgKey(m), m]));
  const out = ours.map((m) => { const o = byKey.get(msgKey(m)); return o?.resolved && !m.resolved ? { ...m, resolved: o.resolved } : m; });
  const have = new Set(out.map(msgKey));
  for (const m of out) if (m.pk) have.add(m.pk);
  for (const m of saved) if (!have.has(msgKey(m))) out.push(m);
  return out.map((m, i) => [m, i]).sort((a, b) => (Date.parse(a[0].at || 0) || 0) - (Date.parse(b[0].at || 0) || 0) || a[1] - b[1]).map(([m]) => m);
}
const lastInbound = (st) => st.messages.filter((m) => m.role === 'user' && m.at).map((m) => Date.parse(m.at)).sort().pop() || 0;
export const windowOpen = (st) => Date.now() - lastInbound(st) < WINDOW_MS;
function quietNow() {
  const [a, b] = String(process.env.WA_QUIET || '23-9').split('-').map(Number);
  const h = nowIST().getUTCHours();
  if (Number.isNaN(a) || Number.isNaN(b) || a === b) return false;
  return a > b ? h >= a || h < b : h >= a && h < b;
}
// One nudge per quiet spell: not again until they write back
const nudgedSinceInbound = (st) => st.messages.some((m) => m.meta === 'nudge' && Date.parse(m.at) > lastInbound(st));

// ---------- what needs a person right now (live from Notion) ----------
// A deal's next step that is news (waiting on the brand or on payment) or team work, not a decision for Harsh
export function notHarshsCall(nextAction = '') {
  const t = String(nextAction || '').trim();
  if (!t) return false;
  if (/^waiting on us\b/i.test(t)) return false;
  return /^(waiting (for|on)\b|paid, nothing left|nothing (pending|left)|collect noocap cut)/i.test(t)
    || /^(editor|shreya|prateek|the editor|script writer)\b/i.test(t)
    || /^(write|film|edit|render|send [^.]{0,40}\b(draft )?script)\b/i.test(t)
    || /\b(filming|revising the script|making the brand's changes)\b/i.test(t);
}
export async function digestItems() {
  const { listDrafts } = await import('./outbox.js');
  const { openDeals } = await import('./briefs.js');
  const today = todayIST();
  const [drafts, deals] = await Promise.all([listDrafts().catch(() => []), openDeals().catch(() => [])]);
  // Emails that send themselves (scripts, follow-ups) are not Harsh's to approve: no Send / Edit / Reject card for them
  // (the ElevenLabs x Duncan script came to him as an approval card on Nov 4 after he said scripts go out on their own)
  let auto = [];
  try { auto = (await import('./heartbeat.js')).AUTO_KINDS; } catch { /* show everything */ }
  const waiting = drafts.filter((d) => d.status === 'Draft' && !(auto.includes(d.kind) && !/^Needs you/i.test(d.why || '')) && !/^Brief chase/i.test(d.why || ''));
  const failed = drafts.filter((d) => d.status === 'Failed');
  // Needs Check is ticked on every stage change, so "Waiting for PromoCut to approve", "Waiting for payment" and team
  // work ("Editor making the brand's changes", "Send Luma AI the draft script") reached Harsh's morning digest as asks
  // (system check, Nov 5). Only deals with something he has to decide stay in the list.
  const decide = deals.filter((d) => d.needsCheck && !notHarshsCall(d.nextAction));
  // An overdue invoice that already has a chase waiting shows once, as that draft's card
  const chasing = new Set(waiting.filter((d) => d.kind === 'Payment chase').map((d) => d.dealId).filter(Boolean));
  const overdue = deals.filter((d) => d.stage === 'Invoiced' && !d.paidDate && d.invoiceDue && String(d.invoiceDue).slice(0, 10) < today && !chasing.has(d.id));
  return { waiting, failed, decide, overdue, count: waiting.length + failed.length + decide.length + overdue.length };
}

export function draftCard(d) {
  const lines = [
    `📬 *${d.brand || (String(d.why || '').match(/^Brief chase \d of \d: (.+?) has not/) || [])[1] || String(d.subject || '').replace(/^(re|fwd?):\s*/i, '').slice(0, 50) || 'Brand'}${d.creator ? ' × ' + d.creator : ''}* · ${String(d.kind || 'email').toLowerCase()}`,
    `To: ${d.to || '⚠️ no address yet'}`,
    d.why ? `_${String(d.why).replace(/\s*\[[^\]]*\]/g, '').slice(0, 220)}_` : '',
    d.attach && d.attach !== 'None' ? `📎 ${d.attach === 'File' ? 'your file' : d.attach} attached` : '',
    '',
    String(d.body || '').slice(0, 520) + (String(d.body || '').length > 520 ? '…' : ''),
  ];
  return lines.filter((l, i) => l || i === 4).join('\n');
}
export const draftButtons = (id) => [{ id: `send:${id}`, title: '✅ Send' }, { id: `edit:${id}`, title: '✏️ Edit' }, { id: `reject:${id}`, title: '✖️ Reject' }];
// The WhatsApp message id of a card we sent, so a swipe-reply to that card edits its draft
export const sentId = (r) => r?.messages?.[0]?.id || '';

// System check Dec 3: Pratham got the Gamut x Lindsay reply card at 03:32 UTC and the same card again five minutes
// later in the morning round-up (rule 11). The round-up now leaves out a card cardedRecently() already sent.
export async function sendDigest(st, { intro = true, skipRecent = false } = {}) {
  const to = st.person.number;
  const it = await digestItems();
  // The morning round-up leaves out cards sent in the last hours; the count line still includes them
  if (skipRecent) it.cards = it.waiting.filter((d) => !cardedRecently(st, d.id));
  if (!it.count) { await sendText(to, 'All clear: nothing is waiting for you right now.'); record(st, 'All clear: nothing waiting.', 'digest'); return 0; }
  const head = [
    intro ? `Here's what needs you, ${st.person.name}:` : '',
    it.waiting.length ? `• *${it.waiting.length}* email${it.waiting.length > 1 ? 's' : ''} to approve` : '',
    it.failed.length ? `• *${it.failed.length}* email${it.failed.length > 1 ? 's' : ''} failed to send (open Approvals)` : '',
    ...it.decide.slice(0, 5).map((d) => `• 🙋 ${d.brand} × ${d.creator}: ${String(d.nextAction || 'your call').slice(0, 120)}`),
    ...it.overdue.slice(0, 5).map((d) => `• ⏳ ${d.brand} × ${d.creator}: invoice overdue since ${String(d.invoiceDue).slice(0, 10)}`),
  ].filter(Boolean).join('\n');
  await sendText(to, head);
  record(st, head, 'digest');
  for (const d of (it.cards || it.waiting).slice(0, 5)) {
    const r = await sendButtons(to, draftCard(d), draftButtons(d.id));
    record(st, draftCard(d), 'draft', { draft: d.id, wid: sentId(r) });
  }
  if ((it.cards || it.waiting).length > 5) await sendText(to, `…and ${(it.cards || it.waiting).length - 5} more in Approvals${appUrl() ? ': ' + appUrl() + '/#approvals' : ''}`);
  return it.count;
}

export function record(st, content, meta, extra = {}) {
  st.messages.push({ role: 'assistant', content: waText(content).slice(0, 1500), meta, at: new Date().toISOString(), ...extra });
}

// ---------- catching up after a quiet spell ----------
// Brand updates the PM logged while this chat was closed, then the drafts still waiting (with buttons).
const ICON = [[/^brand reply:/i, '💬'], [/^script approved:/i, '✅'], [/^script changes/i, '✏️'], [/^payment confirmed:/i, '💸'], [/^price agreed:/i, '💰'],
  [/^brief (filed|updated):/i, '📝'], [/^video feedback:/i, '🎬'], [/^invoice/i, '🧾'], [/^auto-sent:/i, '📤'], [/^new (offer|lead)/i, '🆕']];
// After a quiet spell, one short message instead of a pile: how many updates and emails are waiting, with buttons
// to open either. The full list and the draft cards come only when they tap.
export async function catchUp(st, sinceIso) { // eslint-disable-line no-unused-vars
  const drafts = (await digestItems().catch(() => ({ count: 0 }))).count;
  // Only things waiting for him open the chat again; brand news he can read on Discord or ask for
  if (!drafts) return;
  const parts = [drafts ? `${drafts} thing${drafts === 1 ? '' : 's'} waiting for you` : ''].filter(Boolean).join(' and ');
  const btns = [{ id: 'DIGEST', title: '📬 Show me' }];
  const text = `While you were away: ${parts}. Tap to see them.`;
  const res = await sendButtons(st.person.number, text, btns);
  record(st, text, 'catchup', { wid: sentId(res) });
}

export async function catchUpList(st, sinceIso) {
  const since = new Date(Math.max(Date.parse(sinceIso) || 0, Date.now() - 7 * 864e5)).toISOString();
  const r = await notion('POST', '/data_sources/4215bfda-0191-4e77-a40b-4c2d8b6e0d70/query', {
    page_size: 60,
    filter: { and: [{ property: 'Area', select: { equals: 'Brand deals' } }, { property: 'Time', date: { after: since } }] },
    sorts: [{ property: 'Time', direction: 'ascending' }],
  }).catch(() => ({ results: [] }));
  const lines = [];
  for (const p of r.results || []) {
    const ev = plain(p.properties?.Event) || '';
    if (!ev || /^(skipped|our side|unmatched|autopilot|claim:)/i.test(ev)) continue;
    const icon = (ICON.find(([re]) => re.test(ev)) || [null, '•'])[1];
    const what = ev.replace(/^[^:]{0,30}:\s*/, '');
    const why = (plain(p.properties?.Rule) || '').replace(/^Brief catcher:?\s*/i, '').split(/(?<=[.!?])\s/)[0].slice(0, 140);
    const did = (plain(p.properties?.Details) || '').split('\n')[0].slice(0, 90);
    lines.push(`${icon} *${what}*${why ? ' · ' + why : did ? ' · ' + did : ''}`);
  }
  const head = `While this chat was closed (since ${new Date(since).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}), here's what came in:`;
  if (lines.length) {
    const shown = lines.slice(-15);
    const text = [head, ...shown, lines.length > 15 ? `…plus ${lines.length - 15} earlier updates. Ask me about any brand for the details.` : ''].filter(Boolean).join('\n');
    await sendText(st.person.number, text);
    record(st, text, 'catchup');
  } else {
    await sendText(st.person.number, 'Nothing new came in from brands while this chat was closed.');
  }
}

// ---------- pushing alerts ----------
// Free text while the chat is open; otherwise one template nudge, and the details come when they tap "Show me".
async function push(build) {
  if (!waOn() || quietNow()) return;
  for (const person of people()) {
    try {
      const st = await loadState(person);
      let open = windowOpen(st);
      if (open) {
        try { await build(st); } catch (e) {
          // 131047: Meta says the 24-hour window has closed after all, so fall back to the nudge
          if (!/131047|re-engagement/i.test(e.message)) throw e;
          open = false;
        }
      }
      if (!open && !nudgedSinceInbound(st)) {
        const it = await digestItems();
        if (!it.count) continue;
        await sendNudge(person, it.count);
        record(st, `(nudge: ${it.count} items waiting)`, 'nudge');
      }
      await saveState(st);
    } catch (e) {
      console.error('WhatsApp push failed', person.name, e.message);
      await reportPushFailure(person, e).catch(() => {});
    }
  }
}

// A failed alert used to vanish into the server logs. Now it lands in the Agent Log (at most once every 6 hours per
// person) with a plain reason, e.g. the reminder template is missing or the account has no payment method.
// The in-memory Map alone forgot every cold start on Vercel, so the same template failure for Pratham was logged six
// times between 09:06 and 11:36 IST on Nov 10 (system check). The Agent Log itself is now the memory: a failure for
// this person already logged in the last 6 hours means this one is not logged again.
const lastFailLog = new Map();
const AGENT_LOG_DS = '4215bfda-0191-4e77-a40b-4c2d8b6e0d70';
export function recentFailFilter(name, now = Date.now()) {
  return { and: [
    { property: 'Event', title: { equals: `WhatsApp alert to ${name} failed` } },
    { timestamp: 'created_time', created_time: { after: new Date(now - 6 * 36e5).toISOString() } },
  ] };
}
async function reportPushFailure(person, e) {
  const last = lastFailLog.get(person.number) || 0;
  if (Date.now() - last < 6 * 36e5) return;
  lastFailLog.set(person.number, Date.now());
  const seen = await notion('POST', `/data_sources/${AGENT_LOG_DS}/query`, { page_size: 1, filter: recentFailFilter(person.name) }).catch(() => ({ results: [] }));
  if ((seen.results || []).length) return;
  const msg = String(e?.message || e);
  const why = /132001|template name does not exist|132000|Template/i.test(msg) ? `The "${process.env.WA_TEMPLATE || 'pm_needs_you'}" template is missing or not approved yet in WhatsApp Manager, so the PM can't reopen a chat that has been quiet for 24 hours.`
    : /131042|payment|eligibility/i.test(msg) ? 'Meta needs a payment method on the WhatsApp account before it delivers templates (WhatsApp Manager > Payment settings).'
    : /131047|re-engagement/i.test(msg) ? 'The 24-hour chat window is closed. Send the bot any message to reopen it.'
    : /API access blocked/i.test(msg) ? 'Meta has blocked API access for the NOOCAP MANAGER app or the business account. Check the app\'s Alert Inbox and Required actions on developers.facebook.com, and Business Support Home / Account quality in Meta Business Suite for a restriction.'
    : /\b190\b|expired|invalid.*token|access token/i.test(msg) ? 'The WhatsApp token (WA_TOKEN in Vercel) was rejected. Generate a new one and redeploy.'
    : 'WhatsApp refused the message.';
  const { log } = await import('./briefs.js');
  await log({ event: `WhatsApp alert to ${person.name} failed`, outcome: 'Error', email: { messageId: '' }, details: `${why}\n\n${msg}`.slice(0, 1800), area: 'System', source: 'WhatsApp' });
  // The log alone told nobody (58 failed alerts, Dec 3-24): the same 6-hourly report goes to Discord with what is waiting
  const it = await digestItems().catch(() => ({ count: 0 }));
  if (it.count) await postToPm(waitingText(person.name, it.count, why)).catch(() => false);
}
export const waitingText = (name, count, why) => `📵 **WhatsApp couldn't reach ${name}: ${count} item${count === 1 ? '' : 's'} waiting**\n• Send the PM any message on WhatsApp and it shows them, or open Approvals in HQ\n• Why: ${why}`;

// System check Nov 29 (HoneyBook x Chris): pm_needs_you has been missing in WhatsApp Manager since at least Nov 27, so
// every nudge failed and brand asks (Dori's MyCo account email + go-live date) sat queued in a closed chat that nobody
// opened. When the nudge fails, the ask also goes once to Discord #pm-alerts so Harsh still sees it the same hour.
// Posted straight to the webhook (not discord()), so it is never forwarded back to WhatsApp.
export function discordAskText(text) {
  return `${String(text || '').replace(/\n\nSwipe-reply to this message[^\n]*/, '\n\nWhatsApp could not reach you (the chat is closed and the reopen template failed). Answer the PM on WhatsApp with it and it drafts the email.')}`.slice(0, 1900);
}
const postAskToDiscord = (text, forward = '') => postToPm(discordAskText(text) + (forward ? `\n\n${forward}` : ''));
async function postToPm(content) {
  const hook = process.env.DISCORD_PM_WEBHOOK;
  if (!hook) return false;
  const res = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content, flags: 4, allowed_mentions: { parse: [] } }) });
  return res.ok;
}

// A brand asked for something only we have (ad codes, analytics): ask first, draft after the answer comes in
// Luma AI x Lindsay, Dec 2 (afternoon system check): the reader returned info_needed = true (a boolean), so Harsh got
// "is asking for: *true*" and the deal's Next Action read "Waiting on us: true". A need that is not real words falls
// back to the brand's own question.
export function askNeed(need, theirMessage) {
  const n = typeof need === 'string' ? need.trim() : '';
  if (n && !/^(true|false|null|undefined|yes|no)$/i.test(n)) return n;
  const q = (String(theirMessage || '').replace(/\s+/g, ' ').match(/[^.?!]*\?/) || [])[0];
  return q ? `an answer to their question: "${q.trim().slice(0, 200)}"` : 'an answer to their latest email (below)';
}
// Fotor x Chris, Dec 21 (afternoon system check): Marina's new email said invoices must follow Fotor's own templates,
// but the reader carried the deal's older open item, so Harsh read "is asking for: Ads Code and bio link update
// confirmation" above a quote about invoice templates. When the need shares no word with the brand's newest email, the
// headline says so and points at the email instead of passing the old item off as the new ask. Pure.
export function needForEmail(need, text) {
  const n = String(need || '').trim();
  const words = (n.toLowerCase().match(/[a-z]{3,}/g) || []).filter((w) => !/^(and|the|for|you|your|with|from|our|this|that|send|sent|them|they|about|their|there|which|would|could|confirm|confirmation|update|updates|please|thanks|answer|question)$/.test(w));
  if (!n || !words.length) return n;
  const body = String(text || '').toLowerCase();
  if (!body.trim() || words.some((w) => body.includes(w.slice(0, 5)))) return n;
  return `an answer to their latest email (below); still open from before: ${n}`;
}
export async function askForInfo(ask) {
  ask = { ...ask, need: askNeed(ask.need, ask.theirMessage) };
  const invoiceTip = /\binvoice\b/i.test(String(ask.need || '')) ? `\n\nIf it's the invoice they want, just tell me "raise the ${ask.brand} invoice for ${ask.creator || 'the creator'}" and I'll make it.` : '';
  const text = ask.message || `🙋 *${ask.brand} × ${ask.creator || '?'}* is asking for: *${ask.need}*\n\n_"${String(ask.theirMessage || '').replace(/\s+/g, ' ').slice(0, 300)}"_\n\nSwipe-reply to this message with it (text, codes, links or a file) and I'll draft the email to them with it. Nothing is written until then.${invoiceTip}`;
  // At night or while the chat is closed the question waits in the chat and goes out with the next message or the
  // morning round-up (it used to be dropped: a brand asking at 23:30 was never passed on)
  if (!waOn()) return;
  let postedToDiscord = false;
  for (const person of people()) {
    try {
      const st = await loadState(person);
      // One open question per deal: the inbox and the "we owe" sweep both ask, and each new brand email asked again, so
      // Harsh got the same ChatGPT x Duncan question four times in ten minutes while asking about another deal (Nov 5).
      // A deal already asked in the last 24 hours, still unanswered, is not asked again.
      const dayAgo = Date.now() - 864e5;
      // System check Nov 12 (Readdy AI x Lindsay): a question still queued for this deal (chat closed) is replaced by the
      // newer one instead of blocking it. The queued "re-share the video link" ask kept Harper's newer question (confirm
      // the Cooperation Confirmation Letter) from ever reaching Harsh, and the stale one went out at the next catch-up.
      const queued = ask.dealId && st.messages.find((m) => m.meta === 'pending-ask' && m.infoAsk?.dealId === ask.dealId && !m.resolved);
      if (queued) { queued.content = waText(text).slice(0, 1500); queued.infoAsk = ask; queued.at = new Date().toISOString(); await saveState(st); continue; }
      if (ask.dealId && st.messages.some((m) => ['info-ask', 'pending-ask'].includes(m.meta) && m.infoAsk?.dealId === ask.dealId && !m.resolved && Date.parse(m.at || 0) > dayAgo && (!ask.codes || m.infoAsk.codes))) continue;
      let sent = false;
      if (windowOpen(st) && !quietNow()) {
        try { const r = await sendText(st.person.number, text); record(st, text, 'info-ask', { wid: sentId(r), infoAsk: ask }); sent = true; if (ask.forward) await sendText(st.person.number, ask.forward); } catch (e) { if (!/131047|re-engagement/i.test(e.message)) throw e; }
      }
      if (!sent) {
        st.messages.push({ role: 'assistant', content: waText(text).slice(0, 1500), meta: 'pending-ask', infoAsk: ask, at: new Date().toISOString() });
        // Bug hunter Nov 18: a failed nudge (pm_needs_you template missing) threw before saveState, so the queued
        // question was lost and never reached Pratham. Keep the question, then report the nudge failure.
        if (!windowOpen(st) && !nudgedSinceInbound(st) && !quietNow()) {
          try { await sendNudge(person, Math.max(1, (await digestItems().catch(() => ({ count: 1 }))).count)); record(st, '(nudge: a brand is waiting on us)', 'nudge'); }
          catch (e) {
            console.error('WhatsApp info ask failed', person.name, e.message); await reportPushFailure(person, e).catch(() => {});
            if (!postedToDiscord) postedToDiscord = await postAskToDiscord(text, ask.forward).catch(() => false);
          }
        }
      }
      await saveState(st);
    } catch (e) { console.error('WhatsApp info ask failed', person.name, e.message); await reportPushFailure(person, e).catch(() => {}); }
  }
}

// System check Nov 11: Pratham got the same "📬 Gamut × Lindsay · script" card twice in a row for one draft.
// A draft already carded to this person in the last 15 minutes is not carded again.
export function cardedRecently(st, id, now = Date.now()) {
  return (st.messages || []).some((m) => m.meta === 'draft' && m.draft === id && now - Date.parse(m.at || 0) < 15 * 60e3);
}

// A new draft waiting in Approvals
export async function alertDraft(id) {
  if (!waOn()) return;
  const { readDraftById } = await import('./outbox.js');
  const d = await readDraftById(id).catch(() => null);
  if (!d || d.status !== 'Draft') return;
  if (/^Brief chase/i.test(d.why || '')) return; // sends itself, no approval card
  if (!d.brand && d.dealId) { try { const p = await notion('GET', `/pages/${d.dealId}`); d.brand = plain(p.properties?.['Brand Name']); } catch { /* ignore */ } }
  await push(async (st) => {
    if (cardedRecently(st, d.id)) return; // one card per draft (rule 11)
    const r = await sendButtons(st.person.number, draftCard(d), draftButtons(d.id));
    record(st, draftCard(d), 'draft', { draft: d.id, wid: sentId(r) });
    if (d.attach && d.attach !== 'None') await sendDraftAttachment(st.person.number, d.id).catch(() => {});
  });
}

// Discord pings that need a person get mirrored to WhatsApp (drafts come through alertDraft, with buttons)
// Only what needs Harsh to act reaches WhatsApp: over-to-you, couldn't-send, a lead needing his call. Everything that is
// just news (script going out, cut ready, script changes passed on, unpaid timers) stays on Discord (Harsh, Nov 4:
// "don't clutter WhatsApp")
const FORWARD = () => String(process.env.WA_FORWARD || '🙋,⚠️,💬,🟡').split(',').map((x) => x.trim()).filter(Boolean);
export async function forward(content) {
  if (!waOn()) return;
  const text = waText(content).replace(/^\s+/, '');
  if (!FORWARD().some((e) => text.startsWith(e))) return;
  // A drafted reply already arrives as its own card with Send / Edit / Reject, so the Discord line about it is skipped
  if (/· reply drafted/i.test(text)) return;
  // The question itself already arrived as its own swipe-reply message (askForInfo): the Discord copy would be a second one
  if (/they need something from us/i.test(text)) return;
  await push(async (st) => { if (alreadySent(st, text)) return; const r = await sendText(st.person.number, text); record(st, text, 'alert', { wid: sentId(r) }); });
}

// "One WhatsApp message per thing" (a lesson seen 4 times: one brand email became 3 messages, the same card got two
// "script ready" messages back to back). Anything whose first line, or the brand × creator it names, already went to
// this person in the last hour is not sent again.
const headOf = (t) => String(t || '').split('\n')[0].replace(/[^\p{L}\p{N} ×x]/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 90);
const pairOf = (t) => (String(t || '').match(/([A-Z][\w.&' -]{1,30}?)\s*[×x]\s*([A-Z][\w]+)/) || []).slice(1, 3).join(' × ').toLowerCase();
export function alreadySent(st, text, mins = 60) {
  const since = Date.now() - mins * 60e3, h = headOf(text), pair = pairOf(text);
  return (st?.messages || []).some((m) => m.role === 'assistant' && Date.parse(m.at || 0) > since && (headOf(m.content) === h || (pair && pairOf(m.content) === pair && headOf(m.content).split(' ').slice(0, 3).join(' ') === h.split(' ').slice(0, 3).join(' '))));
}

// ---------- brand contracts, as the actual file ----------
// The PDF is uploaded to WhatsApp once (Meta keeps it 30 days) and the same media id goes to everyone. If someone's chat
// is closed or it's quiet hours, the contract waits in their chat state and arrives the moment the chat opens again
// (their next message, or the morning round-up), so a contract is never lost to the 24-hour rule.
async function uploadMedia(file) {
  const buf = Buffer.from(String(file.data || ''), 'base64');
  if (!buf.length || buf.length > 100e6) return null;
  const type = file.mimeType && file.mimeType !== 'application/octet-stream' ? file.mimeType : /\.docx$/i.test(file.filename || '') ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : /\.doc$/i.test(file.filename || '') ? 'application/msword' : 'application/pdf';
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', type);
  form.append('file', new Blob([buf], { type }), file.filename || 'contract.pdf');
  const res = await fetch(`${GRAPH()}/media`, { method: 'POST', headers: { authorization: `Bearer ${String(process.env.WA_TOKEN || '').trim()}` }, body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) throw new Error(`WhatsApp upload ${res.status}: ${JSON.stringify(data.error || data).slice(0, 300)}`);
  return data.id;
}
const sendDocument = (to, doc) => (doc.image ? api({ to, type: 'image', image: { id: doc.id } }) : api({ to, type: 'document', document: { id: doc.id, filename: String(doc.filename || 'contract.pdf').slice(0, 240) } }));

// The exact file a draft will carry (script PDF, invoice, the file Harsh sent), so it can be checked before Send
export async function sendDraftAttachment(to, draftId) {
  const { previewAttachment } = await import('./outbox.js');
  let file;
  try { file = await previewAttachment(draftId); } catch { return false; } // no attachment on this email
  if (!file?.data || /text\/html/.test(file.mimeType || '')) return false;
  const id = await uploadMedia(file);
  if (!id) return false;
  await sendDocument(to, { id, filename: file.filename, image: /^image\//.test(file.mimeType || '') });
  return true;
}

async function deliverDocs(st, text, docs) {
  const r = await sendText(st.person.number, text);
  for (const d of docs || []) await sendDocument(st.person.number, d);
  return r;
}

// Text plus files (contracts, payment proof) to everyone on WhatsApp; images arrive as photos, the rest as documents
// A contract still queued for a closed chat is cancelled (it was not a contract: Vmake AI x Lindsay, Dec 11, a brief and
// an affiliate guide were filed as a contract). The queued copy is only marked resolved, so the merge keeps it cancelled.
export async function dropQueuedDocs(match) {
  const want = String(match || '').toLowerCase();
  if (!want || !waOn()) return 0;
  let n = 0;
  for (const person of people()) {
    const st = await loadState(person, { fresh: true });
    let hit = 0;
    for (const m of st.messages) if (m.meta === 'pending-doc' && !m.resolved && String(m.content || '').toLowerCase().includes(want)) { m.resolved = 'cancelled: not a contract'; hit++; }
    if (hit) { await saveState(st); n += hit; }
  }
  return n;
}
export async function sendContract({ text, files = [], label = 'contract' }) {
  if (!waOn()) return { sent: 0, queued: 0, docs: 0 };
  const docs = [];
  let uploadError = '';
  for (const f of files.slice(0, 3)) {
    try { const id = await uploadMedia(f); if (id) docs.push({ id, filename: f.filename || 'contract.pdf', image: /^image\//i.test(f.mimeType || '') }); } catch (e) { uploadError = e.message; console.error('WhatsApp contract upload failed', e.message); }
  }
  const body = files.length && !docs.length ? `${text}\n\n⚠️ I couldn't attach the file here, it's in the email.` : text;
  let sent = 0, queued = 0;
  for (const person of people()) {
    try {
      const st = await loadState(person);
      let done = false;
      if (windowOpen(st) && !quietNow()) {
        try { const r = await deliverDocs(st, body, docs); record(st, body, 'alert', { wid: sentId(r) }); done = true; } catch (e) {
          if (!/131047|re-engagement/i.test(e.message)) throw e;
        }
      }
      if (done) sent++;
      else {
        st.messages.push({ role: 'assistant', content: waText(body).slice(0, 1500), meta: 'pending-doc', docs, at: new Date().toISOString() });
        queued++;
        // Same as askForInfo: a failed nudge must not lose the queued contract (it threw before saveState)
        if (!windowOpen(st) && !nudgedSinceInbound(st) && !quietNow()) {
          try {
            await sendNudge(person, Math.max(1, (await digestItems().catch(() => ({ count: 1 }))).count));
            record(st, `(nudge: a ${label} is waiting)`, 'nudge');
          } catch (e) { console.error('WhatsApp contract nudge failed', person.name, e.message); await reportPushFailure(person, e).catch(() => {}); }
        }
      }
      await saveState(st);
    } catch (e) {
      console.error('WhatsApp contract failed', person.name, e.message);
      await reportPushFailure(person, e).catch(() => {});
    }
  }
  return { sent, queued, docs: docs.length, uploadError };
}

// Contracts that came in while this chat was closed or quiet
// System check Nov 12 (Readdy AI x Lindsay): a queued ask goes out only if the deal has not moved since it was queued.
// Our email after it (we already re-sent the link) or a newer brand email (Harper confirmed she could open it) means
// the question is answered or replaced; the newer email makes its own ask.
export function queuedAskStale(queuedAt, deal) {
  const t = Date.parse(queuedAt || 0);
  if (!t || !deal) return false;
  const ours = Date.parse(deal.lastOur || 0) || 0;
  const theirs = Date.parse(deal.lastBrand || 0) || 0;
  return ours > t || theirs > t + 60e3;
}
async function askIsStale(m) {
  const id = m.infoAsk?.dealId;
  if (!id) return false;
  try {
    const p = await notion('GET', `/pages/${id}`);
    const d = (k) => p.properties?.[k]?.date?.start || '';
    return queuedAskStale(m.at, { lastOur: d('Last Our Reply'), lastBrand: d('Last Brand Reply') });
  } catch { return false; }
}

// A queued message whose text already went out after it was queued (an earlier run sent it, then a merge brought the
// queued copy back) is never sent again (system check, Nov 17: the repeat loop above).
export function pendingAlreadySent(st, m) {
  const t = Date.parse(m.at || 0) || 0;
  return st.messages.some((x) => x !== m && ['alert', 'info-ask'].includes(x.meta) && x.content === m.content && (Date.parse(x.at || 0) || 0) >= t);
}
export function oneQueuedAskPerDeal(messages) {
  const newest = new Map();
  for (const m of messages || []) {
    const id = m.meta === 'pending-ask' && m.infoAsk?.dealId;
    if (!id) continue;
    const prev = newest.get(id);
    if (!prev || (Date.parse(m.at || 0) || 0) >= (Date.parse(prev.at || 0) || 0)) newest.set(id, m);
  }
  for (const m of messages || []) {
    const id = m.meta === 'pending-ask' && m.infoAsk?.dealId;
    if (id && newest.get(id) !== m) { m.meta = 'stale-ask'; m.resolved = 'replaced by a newer ask for this deal'; }
  }
  return messages;
}
export async function flushPending(st) {
  for (const m of st.messages.filter((x) => ['pending-ask', 'pending-doc'].includes(x.meta))) {
    m.pk = pendingKey(m);
    if (pendingAlreadySent(st, m)) { m.meta = m.meta === 'pending-ask' ? 'info-ask' : 'alert'; m.resolved = m.resolved || 'already sent'; }
  }
  // System check Nov 19 (Luma AI x Chris): the inbox and the "we owe" sweep queued two asks for the same deal three
  // minutes apart in Pratham's closed chat (two runs saving at once, then the merge kept both), so both would go out.
  // Only the newest queued ask per deal is sent.
  oneQueuedAskPerDeal(st.messages);
  for (const m of st.messages.filter((x) => x.meta === 'pending-ask')) {
    const A = await import('./adcodes.js');
    if (A.isCodesAsk(m)) {
      const now = await A.refreshAsk(m.infoAsk?.dealId).catch(() => undefined);
      if (now === null) { m.meta = 'stale-ask'; m.resolved = true; continue; }
      if (now) { m.content = waText(now.text).slice(0, 1500); m.infoAsk = { ...m.infoAsk, forward: now.forward, codes: now.codes }; }
    } else if (await askIsStale(m)) { m.meta = 'stale-ask'; m.resolved = true; continue; }
    try { const r = await sendText(st.person.number, m.content); m.wid = sentId(r); m.meta = 'info-ask'; m.at = new Date().toISOString(); if (m.infoAsk?.forward) await sendText(st.person.number, m.infoAsk.forward); }
    catch (e) { if (/131047|re-engagement/i.test(e.message)) return; throw e; }
  }
  for (const m of st.messages.filter((x) => x.meta === 'pending-doc' && !x.resolved)) {
    try {
      const r = await deliverDocs(st, m.content, m.docs);
      m.wid = sentId(r);
    } catch (e) {
      if (/131047|re-engagement/i.test(e.message)) return; // still closed, try again later
      // Meta drops uploaded files after 30 days: the text still goes, the file is in the email
      await sendText(st.person.number, `${m.content}\n\n⚠️ The file expired on WhatsApp's side, it's in the email.`).catch(() => {});
    }
    m.meta = 'alert';
    m.at = new Date().toISOString();
  }
}

// Morning round-up, once a day per person (the heartbeat calls this every run)
export async function morning() {
  if (!waOn()) return;
  const h = nowIST().getUTCHours();
  const at = Number(process.env.WA_MORNING || 9);
  if (h < at || h >= at + 3) return;
  const today = todayIST();
  for (const person of people()) {
    try {
      const st = await loadState(person);
      if (windowOpen(st) && st.messages.some((m) => (m.meta === 'pending-doc' && !m.resolved) || m.meta === 'pending-ask')) { await flushPending(st); await saveState(st); }
      if (st.messages.some((m) => m.meta === 'morning' && m.content === `(morning check ${today})`)) continue;
      const it = await digestItems();
      if (it.count) {
        if (windowOpen(st)) await sendDigest(st, { skipRecent: true });
        else { await sendNudge(person, it.count); record(st, `(morning nudge: ${it.count} items waiting)`, 'nudge'); }
      }
      st.messages.push({ role: 'assistant', content: `(morning check ${today})`, meta: 'morning', at: new Date().toISOString() });
      await saveState(st);
    } catch (e) {
      console.error('WhatsApp morning failed', person.name, e.message);
      await reportPushFailure(person, e).catch(() => {});
      // Once a day, even when it fails: without the marker every 10-minute run retried for three hours
      // (Pratham, Nov 13: 18 failed tries while the pm_needs_you template is missing). Waiting items still reach
      // them the moment they next message the chat.
      try { const st = await loadState(person); if (!st.messages.some((m) => m.meta === 'morning' && m.content === `(morning check ${today})`)) { st.messages.push({ role: 'assistant', content: `(morning check ${today})`, meta: 'morning', at: new Date().toISOString() }); await saveState(st); } } catch { /* next run tries again */ }
    }
  }
}

// ---------- webhook security ----------
export function validSignature(raw, header) {
  const secret = String(process.env.WA_APP_SECRET || '').trim();
  if (!secret) return true; // not set up yet: rely on the number allow-list
  const want = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const got = String(header || '');
  return got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
