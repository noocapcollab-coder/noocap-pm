// Harsh, Dec 16: once an editor posts a video they typed the Notion link, creator and time into #manychat by hand so
// Harsh could set up the comment keyword. Now the board sync sees the card move to "12- Posted" and hands it to an
// n8n workflow ("Posted videos to #manychat"), which posts it in #manychat through the Discord bot, not as the PM.
const HOOK = process.env.POSTED_PING_HOOK || 'https://n8n-production-cd10f.up.railway.app/webhook/noocap-posted-manychat-7c41d2';

const textOf = (p) => {
  if (!p) return '';
  if (p.type === 'title') return (p.title || []).map((t) => t.plain_text).join('').trim();
  if (p.type === 'rich_text') return (p.rich_text || []).map((t) => t.plain_text).join('').trim();
  if (p.type === 'select') return p.select?.name || '';
  if (p.type === 'status') return p.status?.name || '';
  if (p.type === 'multi_select') return (p.multi_select || []).map((o) => o.name).join(', ');
  if (p.type === 'url') return p.url || '';
  return '';
};
const prop = (props, names) => { const k = Object.keys(props || {}).find((x) => names.includes(x.trim().toLowerCase())); return k ? textOf(props[k]) : ''; };

// A move into "12- Posted" from a real earlier status (not a card seen for the first time). Pure.
export function isNewlyPosted(from, to) {
  return /^12\s*-\s*posted$/i.test(String(to || '').trim()) && !!from && !/^12\b/.test(String(from).trim()) && !/^\(/.test(String(from).trim());
}

// The #manychat message, in the shape the editors used. Pure.
export function postedMessage(page, creator, now = new Date()) {
  const props = page.properties || {};
  const title = Object.values(props).map((p) => (p?.type === 'title' ? textOf(p) : '')).find(Boolean) || 'Untitled';
  const caption = prop(props, ['caption', 'insta caption']);
  const kw = (caption.match(/\b(?:comment|dm me)\s+["“'*]*([A-Z0-9][A-Z0-9-]{1,30})\b/i) || [])[1] || '';
  const type = prop(props, ['type']).replace(/https?:\S+/g, '').trim();
  const lead = prop(props, ['lead magnet']);
  const ig = prop(props, ['ig link', 'posted url', 'instagram link']);
  const time = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toUpperCase();
  const lines = [`✅ **Posted: ${title.slice(0, 180)}**`, page.url, `Creator-${creator}`, `Time-${time}`];
  if (type) lines.push(`Type-${type}`);
  if (kw) lines.push(`Keyword-${kw.toUpperCase()}`);
  if (lead) lines.push(`Lead magnet-${lead}`);
  if (ig) lines.push(`Instagram-${ig}`);
  return lines.join('\n');
}

export async function pingPosted(page, creator) {
  try {
    const r = await fetch(HOOK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: postedMessage(page, creator), pageId: page.id, creator }) });
    return r.ok;
  } catch (e) { console.error('posted ping', e.message); return false; }
}
