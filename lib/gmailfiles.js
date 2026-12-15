import { threadSubject, isBounceSubject } from './mime.js';
// Attachments too big for n8n to pass along (Vercel takes at most 4.5 MB per request) arrive with only their name and
// size. The PM fetches them from the noocapcollab Gmail itself, through the n8n "PM · Drive" workflow (read-only Gmail
// message and attachment calls), so a brief PDF still lands on the card and reaches the script writer (Emergent x Chris,
// Nov 19).
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/';
const MAX = 15 * 1024 * 1024;

async function gmailGet(path) {
  const hook = process.env.N8N_DRIVE_WEBHOOK;
  if (!hook) throw new Error('N8N_DRIVE_WEBHOOK is not set');
  const res = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hook-secret': process.env.PM_HOOK_SECRET || '' }, body: JSON.stringify({ method: 'GET', url: GMAIL + path }) });
  let j = {};
  try { j = await res.json(); } catch { /* empty */ }
  if (!res.ok || j.ok === false) throw new Error('Gmail: ' + (j.error || `n8n returned ${res.status}`));
  return j.data ?? j;
}

export function partsWithFiles(payload, out = []) {
  if (!payload) return out;
  if (payload.filename && payload.body?.attachmentId) out.push({ filename: payload.filename, mimeType: payload.mimeType || '', size: payload.body.size || 0, attachmentId: payload.body.attachmentId });
  for (const p of payload.parts || []) partsWithFiles(p, out);
  return out;
}

// A video or other file n8n lists by name only (nameOnly) is never fetched: it is only named to the editor (Dec 15)
export const needsFetch = (a) => a && !a.data && !a.nameOnly && a.filename && (!a.size || a.size <= MAX);

// Fills in .data for attachments that came without it. Never throws: a file it can't get stays as it was.
export async function hydrateAttachments(email) {
  const missing = (email?.attachments || []).filter(needsFetch);
  if (!missing.length || !email.gmailId) return email;
  try {
    const msg = await gmailGet(`${encodeURIComponent(email.gmailId)}?format=full`);
    const parts = partsWithFiles(msg.payload);
    for (const a of missing) {
      const p = parts.find((x) => x.filename === a.filename) || parts.find((x) => x.filename.toLowerCase() === String(a.filename).toLowerCase());
      if (!p) continue;
      try {
        const r = await gmailGet(`${encodeURIComponent(email.gmailId)}/attachments/${encodeURIComponent(p.attachmentId)}`);
        if (r?.data) { a.data = Buffer.from(String(r.data).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('base64'); a.mimeType = a.mimeType || p.mimeType; a.fetched = true; }
      } catch (e) { console.error('attachment fetch', a.filename, e.message); }
    }
  } catch (e) { console.error('gmail message fetch', e.message); }
  return email;
}

// Brief documents (PDF, Word, slides) the brand attached in this thread over the last `hours`, fetched from Gmail. Used
// when a brief update has no file of its own: the brief PDF came in an earlier email that was held, so it never reached
// the card (Emergent x Chris, Nov 19). `skip` filters out contracts, invoices and the like.
export async function threadBriefFiles(threadId, { hours = 48, skip = /contract|agreement|invoice|receipt|w-?9|nda/i, limit = 2 } = {}) {
  if (!threadId) return [];
  try {
    const hook = process.env.N8N_DRIVE_WEBHOOK;
    if (!hook) return [];
    const res = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hook-secret': process.env.PM_HOOK_SECRET || '' }, body: JSON.stringify({ method: 'GET', url: `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}?format=full` }) });
    const j = await res.json().catch(() => ({}));
    const msgs = (j.data || j).messages || [];
    const since = Date.now() - hours * 36e5;
    const out = [];
    for (const m of msgs.slice().reverse()) {
      if (Number(m.internalDate || 0) < since) continue;
      const from = ((m.payload?.headers || []).find((h) => /^from$/i.test(h.name)) || {}).value || '';
      if (/noocap/i.test(from)) continue;
      for (const p of partsWithFiles(m.payload)) {
        if (out.length >= limit || skip.test(p.filename) || !/\.(pdf|docx?|pptx?)$/i.test(p.filename) || out.some((o) => o.filename === p.filename)) continue;
        const a = { filename: p.filename, mimeType: p.mimeType, size: p.size };
        await hydrateAttachments({ gmailId: m.id, attachments: [a] });
        if (a.data) out.push(a);
      }
    }
    return out;
  } catch (e) { console.error('thread brief files', e.message); return []; }
}

// When someone on our side last wrote in a noocapcollab thread (ms), or 0. `ours(fromHeader)` says who is ours. Read
// straight from Gmail, so a reply sent by hand from Gmail or by the creator's team (reply all) counts even when the
// Agent Log never saw it (Harsh, Dec 7: replied-to emails kept waiting in Approvals). Throws when Gmail can't be read.
export async function ourLastInThread(threadId, ours) {
  if (!threadId) return 0;
  const hook = process.env.N8N_DRIVE_WEBHOOK;
  if (!hook) throw new Error('N8N_DRIVE_WEBHOOK is not set');
  const res = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hook-secret': process.env.PM_HOOK_SECRET || '' }, body: JSON.stringify({ method: 'GET', url: `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}?format=metadata&metadataHeaders=From` }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.ok === false) throw new Error('Gmail: ' + (j.error || `n8n returned ${res.status}`));
  return lastOursAt((j.data || j).messages || [], ours);
}
// The subject to reply under when the deal's stored subject is a bounce notice: the brand's latest subject (kept even when
// it is the bounce's, so a conversation the brand already carries on under it is not split), else the newest real subject
export async function realThreadSubject(threadId, ours) {
  if (!threadId) return '';
  const hook = process.env.N8N_DRIVE_WEBHOOK;
  if (!hook) return '';
  const res = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hook-secret': process.env.PM_HOOK_SECRET || '' }, body: JSON.stringify({ method: 'GET', url: `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject` }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.ok === false) return '';
  return pickThreadSubject((j.data || j).messages || [], ours);
}
export function pickThreadSubject(messages, ours) {
  const head = (m, n) => ((m.payload?.headers || []).find((h) => h.name.toLowerCase() === n) || {}).value || '';
  const sent = (messages || []).filter((m) => !(m.labelIds || []).includes('DRAFT') && head(m, 'subject'))
    .sort((a, b) => Number(a.internalDate || 0) - Number(b.internalDate || 0));
  const mailer = (f) => /mailer-daemon|postmaster|mail delivery/i.test(f);
  const brand = sent.filter((m) => { const f = head(m, 'from'); return f && !ours(f) && !mailer(f); });
  if (brand.length) return threadSubject(head(brand[brand.length - 1], 'subject'));
  const real = sent.filter((m) => !isBounceSubject(head(m, 'subject')));
  return real.length ? threadSubject(head(real[real.length - 1], 'subject')) : '';
}
// Pure: the newest message time (ms) among those whose From is ours, ignoring drafts
export function lastOursAt(messages, ours) {
  let t = 0;
  for (const m of messages || []) {
    if ((m.labelIds || []).includes('DRAFT')) continue;
    const from = ((m.payload?.headers || []).find((h) => /^from$/i.test(h.name)) || {}).value || '';
    const at = Number(m.internalDate || 0);
    if (from && ours(from) && at > t) t = at;
  }
  return t;
}
