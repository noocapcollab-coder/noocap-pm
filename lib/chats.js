// Saves every conversation to the PM CHATS database in Notion so history works on any device.
import { notion } from './notion.js';

export const CHATS_DS = '421383c9-9734-4b1c-be37-630d0e89af7a';
const CHUNK = 1900;
const MAX_CHUNKS = 95; // Notion allows 100 text pieces per property

// Bug hunter Dec 23: a piece that ended in the middle of an emoji left half a surrogate pair on each side, Notion
// refused the whole save ("Unable to persist invalid unicode character") and the WhatsApp chat lost the queued question
// or alert it had just recorded. A piece never ends on the first half of a pair.
const highHalf = (c) => c >= 0xd800 && c <= 0xdbff;
export function toRichText(text) {
  const pieces = [];
  let i = 0;
  while (i < text.length && pieces.length < MAX_CHUNKS) {
    let end = Math.min(i + CHUNK, text.length);
    if (end < text.length && highHalf(text.charCodeAt(end - 1))) end--;
    pieces.push({ type: 'text', text: { content: text.slice(i, end).toWellFormed() } });
    i = end;
  }
  return pieces;
}
const fromRichText = (rt) => (rt || []).map((t) => t.plain_text ?? t.text?.content ?? '').join('');

// Keep the newest messages that fit in one property
function fitMessages(messages) {
  let list = messages.slice(-200);
  while (list.length > 2 && JSON.stringify(list).length > CHUNK * MAX_CHUNKS) list = list.slice(2);
  return list;
}

function transcript(messages) {
  let text = messages.map((m) => `${m.role === 'user' ? 'You' : 'PM'}: ${m.content}`).join('\n\n');
  if (text.length > CHUNK * MAX_CHUNKS) text = '…' + text.slice(-(CHUNK * MAX_CHUNKS - 1));
  return text;
}

// A brand's open request (ad code, files...) must survive the save, or Harsh's swipe-reply later can't find it
// (Emergent ad code, Nov 3: the question was saved without it and his answer went nowhere)
function keepAsk(a) {
  const k = ['dealId', 'brand', 'creator', 'need', 'threadId', 'messageRfc', 'subject', 'brandEmail'];
  const out = {};
  for (const x of k) if (a[x]) out[x] = String(a[x]).slice(0, 300);
  // The ad code collector's asks (lib/adcodes.js): without these the creator's link and the answer path are lost (Dec 24)
  if (a.forward) out.forward = String(a.forward).slice(0, 700);
  if (Array.isArray(a.codes)) out.codes = a.codes.slice(0, 6).map(String);
  if (a.theirMessage) out.theirMessage = String(a.theirMessage).slice(0, 600);
  return out;
}

// Every field a message carries is kept (only oversized text is cut). A whitelist here kept dropping new fields
// (infoAsk, file, the forwarded deal's text and creator, script notes), so a button tapped in a later run found
// nothing and asked again (Nov 3 code review).
const LIMIT = { content: 1500, dealText: 9000, notes: 6000, theirMessage: 600 };
function keepValue(v, key) {
  if (v == null || typeof v === 'function') return undefined;
  if (typeof v === 'string') return v.slice(0, LIMIT[key] || 2000).toWellFormed();
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => keepValue(x, key)).filter((x) => x !== undefined);
  if (typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) { if (k === 'data') continue; const y = keepValue(x, k); if (y !== undefined) o[k] = y; } return o; }
  return undefined;
}
export function keepMessage(m) {
  const o = keepValue({ ...m, content: String(m.content || '') }) || {};
  if (m.infoAsk) o.infoAsk = keepAsk(m.infoAsk);
  return o;
}

export async function saveChat({ chatId, channel = 'dashboard', messages }) {
  const clean = fitMessages(messages.map(keepMessage));
  const firstQ = clean.find((m) => m.role === 'user')?.content || 'Chat';
  const channelName = channel === 'whatsapp' ? 'WhatsApp' : channel === 'discord' ? 'Discord' : 'Dashboard chat';
  const properties = {
    Updated: { date: { start: new Date().toISOString() } },
    'Messages Count': { number: clean.length },
    Transcript: { rich_text: toRichText(transcript(clean)) },
    Data: { rich_text: toRichText(JSON.stringify(clean)) },
  };
  if (chatId) {
    try {
      await notion('PATCH', `/pages/${chatId}`, { properties });
      return chatId;
    } catch (e) {
      // page deleted or unreadable: start a fresh one below
    }
  }
  const page = await notion('POST', '/pages', {
    parent: { type: 'data_source_id', data_source_id: CHATS_DS },
    properties: {
      ...properties,
      Title: { title: [{ type: 'text', text: { content: firstQ.replace(/\s+/g, ' ').slice(0, 80) } }] },
      Channel: { select: { name: channelName } },
    },
  });
  return page.id;
}

export async function listChats(limit = 50) {
  const res = await notion('POST', `/data_sources/${CHATS_DS}/query`, {
    page_size: Math.min(limit, 100),
    sorts: [{ property: 'Updated', direction: 'descending' }],
  });
  return (res.results || []).filter((p) => !p.in_trash).map((p) => ({
    id: p.id,
    title: fromRichText(p.properties?.Title?.title) || 'Chat',
    updated: p.properties?.Updated?.date?.start || p.last_edited_time,
    count: p.properties?.['Messages Count']?.number || 0,
    channel: p.properties?.Channel?.select?.name || 'Dashboard chat',
  }));
}

export async function getChat(id) {
  const p = await notion('GET', `/pages/${id}`);
  let messages = [];
  try { messages = JSON.parse(fromRichText(p.properties?.Data?.rich_text) || '[]'); } catch { messages = []; }
  return { id: p.id, title: fromRichText(p.properties?.Title?.title) || 'Chat', messages };
}

export async function deleteChat(id) {
  await notion('PATCH', `/pages/${id}`, { in_trash: true });
}
