// Drive folders for videos. When a card reaches 6- To Film, the PM makes:
//   <Root> / <Creator> / <MONTH> / <Video title>                  (anyone with the link can view: it's the Raw Footage link)
//                                               / Assets         (anyone with the link can view)
//                                               / Edited Videos  (anyone with the link can edit)
//                                                   / HOOK-A, / HOOK-B
// and writes the links back to the card (Assets field + Edited Vid field).
// Google Drive is reached through the n8n "PM · Drive" workflow, which holds the Google login.
import { notion, queryAll, plain, titleOf, clearCache } from './notion.js';
import { BOARDS, DS, todayIST, LATE_WINDOW, boardsSnapshot } from './tools.js';

const FOLDER = 'application/vnd.google-apps.folder';
const API = 'https://www.googleapis.com/drive/v3';
const MAX_PER_RUN = 4;
const lc = (s) => String(s || '').toLowerCase().trim();
const norm = (s) => lc(s).replace(/[^a-z0-9]+/g, '');
const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];

export const rootFolderId = () => {
  const v = String(process.env.DRIVE_ROOT_FOLDER || '').trim();
  return (v.match(/folders\/([\w-]{10,})/) || v.match(/^([\w-]{10,})$/) || [])[1] || null;
};

async function drive(method, path, body) {
  const hook = process.env.N8N_DRIVE_WEBHOOK;
  if (!hook) throw new Error('N8N_DRIVE_WEBHOOK is not set in Vercel.');
  const res = await fetch(hook, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-hook-secret': process.env.PM_HOOK_SECRET || '' },
    body: JSON.stringify({ method, url: API + path, body: body || null }),
  });
  let j = {};
  try { j = await res.json(); } catch { /* empty */ }
  if (!res.ok || j.ok === false) throw new Error('Drive: ' + (j.error || `n8n returned ${res.status}`));
  return j.data ?? j;
}

const q = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const ALL = 'supportsAllDrives=true&includeItemsFromAllDrives=true';

async function listFolders(parent) {
  const query = encodeURIComponent(`'${parent}' in parents and mimeType='${FOLDER}' and trashed=false`);
  const r = await drive('GET', `/files?q=${query}&fields=files(id,name,webViewLink)&pageSize=200&${ALL}`);
  return r.files || [];
}

async function createFolder(parent, name) {
  return drive('POST', `/files?fields=id,name,webViewLink&${ALL}`, { name, mimeType: FOLDER, parents: [parent] });
}

// Find a folder whose name matches (case and punctuation ignored), else create it
async function ensureFolder(parent, name, match) {
  const kids = await listFolders(parent);
  const hit = kids.find(match || ((f) => norm(f.name) === norm(name)));
  return hit || createFolder(parent, name);
}

async function shareAnyone(id, role) {
  try { await drive('POST', `/files/${id}/permissions?${ALL}`, { role, type: 'anyone' }); return true; } catch { return false; }
}

// Card fields we write to
function fieldsOf(page) {
  let assets = null, edited = null, month = null, raw = null;
  for (const [name, p] of Object.entries(page.properties || {})) {
    const n = lc(name);
    if ((n === 'assets' || n === 'asset') && (p.type === 'rich_text' || p.type === 'url') && !assets) assets = [name, p.type, plain(p)];
    if (/^edited ?vid/.test(n) && (p.type === 'url' || p.type === 'rich_text')) edited = [name, p.type, plain(p)];
    if (/^raw ?footage/.test(n) && (p.type === 'url' || p.type === 'rich_text')) raw = [name, p.type, plain(p)];
    if (n === 'month' && p.type === 'select') month = p.select?.name || null;
  }
  return { assets, edited, month, raw };
}
const val = (type, url) => (type === 'url' ? { url } : { rich_text: [{ type: 'text', text: { content: url, link: { url } } }] });

// MONTH tabs like SEPTEMBER, SEPT-OCT, AUGUST-SEPT count as current if they mention this month or next month
export function isCurrentMonthTab(label, today = todayIST()) {
  const m = Number(today.slice(5, 7)) - 1;
  const want = [MONTHS[m], MONTHS[(m + 1) % 12]].map((x) => x.slice(0, 3));
  return String(label).toUpperCase().split(/[^A-Z]+/).some((t) => want.some((w) => t.startsWith(w)));
}

// Which cards need folders: status 6 to 11, has a title, no links yet, not a stale old card
// Boards that get Drive folders on To Film but are not creator boards (no brand deals, pings or reminders read them).
// Harsh, Nov 27: his own HARSH board (NOOCAP IP) gets the same folders. Its Month tags (MAY, JUNE) are old, so the
// folder month comes from today instead.
export const DRIVE_ONLY_BOARDS = [
  { creator: 'Harsh', ds: '340508e9-9dda-80ae-9625-000b82f42207', ignoreMonth: true },
];

export async function cardsNeedingFolders(errors = []) {
  const today = todayIST();
  const stale = new Date(new Date(today + 'T00:00:00Z').getTime() - LATE_WINDOW * 864e5).toISOString().slice(0, 10);
  const out = [];
  // Read the boards from the shared every-minute snapshot. Re-reading every board's whole history from Notion here
  // used to hit Notion's rate limit, and a board that failed to load was skipped without a word, so no folders were made.
  const snap = await boardsSnapshot().catch(() => null);
  for (const b of [...BOARDS, ...DRIVE_ONLY_BOARDS]) {
    let pages = snap?.boards?.[b.ds.replace(/-/g, '')]?.rows || null;
    if (!pages) {
      const since = new Date(Date.now() - 60 * 864e5).toISOString();
      try { pages = await queryAll(b.ds, { timestamp: 'last_edited_time', last_edited_time: { on_or_after: since } }, { useCache: false }); }
      catch (e) { errors.push(`${b.creator}'s board couldn't be read: ${String(e.message).slice(0, 100)}`); continue; }
    }
    for (const page of pages) {
      const status = Object.entries(page.properties || {}).find(([n, p]) => lc(n) === 'status' && (p.type === 'select' || p.type === 'status'));
      const num = parseInt(plain(status?.[1]) || '', 10);
      // Only cards that are at To Film now, or moved past it in the last 2 days. Old cards that were already
      // further along before this feature existed are left alone.
      // 4 days (was 2): the step was skipped from Nov 11 to Nov 14 by the heartbeat's time limit, and cards that moved
      // on in that gap still need their folders
      const fresh = Date.now() - new Date(page.last_edited_time || 0).getTime() < 4 * 864e5;
      if (!(num === 6 || (num >= 7 && num <= 11 && fresh))) continue;
      const title = titleOf(page);
      if (!title || title === 'Untitled') continue;
      const f = fieldsOf(page);
      if (b.ignoreMonth) f.month = null;
      if (!f.edited && !f.assets && !f.raw) continue;  // board has nowhere to put the links
      const postDate = Object.entries(page.properties).find(([n, p]) => p.type === 'date' && /post/i.test(n))?.[1]?.date?.start || null;
      const dueDate = Object.entries(page.properties).find(([n, p]) => p.type === 'date' && /due/i.test(n))?.[1]?.date?.start || null;
      // A card still being worked on counts even when its post date slipped into the past: a due date coming up,
      // or someone touched the card this week. Only untouched old backlog is skipped.
      const active = (dueDate && dueDate.slice(0, 10) >= stale) || Date.now() - new Date(page.last_edited_time || 0).getTime() < 7 * 864e5;
      if (postDate && postDate.slice(0, 10) < stale && !active) continue;
      // Old backlog: skip unless the MONTH tab is this/next month or the post date is coming up
      if (f.month && !isCurrentMonthTab(f.month) && !(postDate && postDate.slice(0, 10) >= stale) && !active) continue;
      const hasLinks = (f.edited && f.edited[2]) || (f.assets && /drive\.google/.test(f.assets[2] || ''));
      if (hasLinks) {
        // folders exist already; only the Raw Footage link (the video folder) is missing
        const src = (f.edited && driveId(f.edited[2])) || (f.assets && driveId(f.assets[2]));
        if (f.raw && !f.raw[2] && src) out.push({ page, title, creator: b.creator, fields: f, rawOnly: src });
        continue;
      }
      if (!f.edited && f.assets && f.assets[2]) continue;
      out.push({ page, title, creator: b.creator, month: f.month, fields: f, postDate });
    }
  }
  return out;
}

// true when the card, as Notion has it now, still lacks what the snapshot said it lacked. Pure.
export function stillNeedsFolders(card, livePage) {
  if (!livePage?.properties) return true;
  if (livePage.archived || livePage.in_trash) return false;
  const f = fieldsOf(livePage);
  if (card.rawOnly) return !!(f.raw && !f.raw[2]);
  return !((f.edited && f.edited[2]) || (f.assets && /drive\.google/.test(f.assets[2] || '')));
}

const driveId = (u) => (String(u || '').match(/folders\/([\w-]{10,})/) || [])[1] || null;
const folderLink = (id) => `https://drive.google.com/drive/folders/${id}`;

// Card already has Assets / Edited Video links: fill Raw Footage with their parent (the video folder)
async function fillRawFootage({ page, title, creator, fields, rawOnly }) {
  const r = await drive('GET', `/files/${rawOnly}?fields=parents&${ALL}`);
  const parent = r.parents?.[0];
  // System check Nov 14 (David Iya · Astryx / Claude minimalistic graphics): the card's Assets or Edited folder is shared
  // from outside our Drive, so Google shows no parent. That never changes, and throwing logged "Drive folders failed" and
  // a Partial heartbeat every 30 minutes all day. There is no video folder of ours to link: skip the card quietly.
  if (!parent) return { title, creator, noParent: true };
  await shareAnyone(parent, 'reader');
  await notion('PATCH', `/pages/${page.id}`, { properties: { [fields.raw[0]]: val(fields.raw[1], folderLink(parent)) } });
  return { title, creator, folder: folderLink(parent), rawOnly: true };
}

// Named the way the editors name them (Dec 14: editors working as noocaptools@gmail.com replaced the PM's "Hook A" /
// "Hook B" with their own "HOOK-A" / "HOOK-B"; a folder they don't own can't be deleted, so Google dropped ~60 of the PM's
// into the root of My Drive). ensureFolder ignores case and punctuation, so an existing "Hook A" is reused, never doubled.
export const HOOK_FOLDERS = ['HOOK-A', 'HOOK-B'];
export const sameFolderName = (a, b) => norm(a) === norm(b);

export async function makeVideoFolders(card) {
  if (card.rawOnly) return fillRawFootage(card);
  const { page, title, creator, month, fields, postDate } = card;
  const root = rootFolderId();
  if (!root) throw new Error('DRIVE_ROOT_FOLDER is not set in Vercel.');
  const monthName = month || MONTHS[Number((postDate || todayIST()).slice(5, 7)) - 1];
  const ck = norm(creator).slice(0, 4);
  const creatorF = await ensureFolder(root, creator, (f) => norm(f.name).startsWith(ck) || norm(f.name).includes(norm(creator)));
  const monthF = await ensureFolder(creatorF.id, monthName, (f) => norm(f.name).includes(norm(monthName)) || norm(f.name) === norm(monthName).slice(0, 3));
  const videoF = await ensureFolder(monthF.id, title.slice(0, 120));
  const assetsF = await ensureFolder(videoF.id, 'Assets');
  const editedF = await ensureFolder(videoF.id, 'Edited Videos');
  // Two hook versions of every edit go in their own folders (Harsh, Dec 1: "in edited videos, create one Hook A folder and
  // one Hook B folder"). They sit inside Edited Videos, so they share its "anyone with the link can edit" access.
  for (const name of HOOK_FOLDERS) await ensureFolder(editedF.id, name);
  // The video folder is the card's Raw Footage link: it was left private, so every editor had to ask for access
  const shared = (await shareAnyone(videoF.id, 'reader')) && (await shareAnyone(assetsF.id, 'reader')) && (await shareAnyone(editedF.id, 'writer'));
  if (!shared) throw new Error(`folders made but sharing failed, open "${title}" in Drive and set it to anyone with the link`);
  const link = (f) => f.webViewLink || `https://drive.google.com/drive/folders/${f.id}`;

  const props = {};
  // never overwrite something the team already typed
  if (fields.assets && !fields.assets[2]) props[fields.assets[0]] = val(fields.assets[1], link(assetsF));
  if (fields.edited && !fields.edited[2]) props[fields.edited[0]] = val(fields.edited[1], link(editedF));
  if (fields.raw && !fields.raw[2]) props[fields.raw[0]] = val(fields.raw[1], link(videoF));
  if (Object.keys(props).length) await notion('PATCH', `/pages/${page.id}`, { properties: props });
  return { title, creator, month: monthName, folder: link(videoF), assets: link(assetsF), edited: link(editedF), shared };
}

// Video folders made before the fix were private: once a day, open the Raw Footage folder of every card that is
// being filmed or edited (6 to 11) to anyone with the link. Sharing is idempotent, so a folder already open is unchanged.
// Bug hunter Nov 22: this shared every live card's folder one Drive call at a time with no time check. Its first real run
// (11:44 IST, the day after its hourly slot was fixed) ate the rest of the heartbeat: "Stopped after 250s, stuck on: after
// Invoices", so Brand pool, the updates digest, sponsor money and the rest of that tick never ran. It now shares a few
// folders at once and stops as soon as the heartbeat is out of time (the next day's run picks up the rest).
const RAW_SHARE_BATCH = 6;
export async function openRawFolders({ late = () => false, share = shareAnyone, snapshot = boardsSnapshot } = {}) {
  const snap = await snapshot().catch(() => null);
  const ids = [];
  for (const b of BOARDS) {
    for (const page of snap?.boards?.[b.ds.replace(/-/g, '')]?.rows || []) {
      const status = Object.entries(page.properties || {}).find(([n, p]) => lc(n) === 'status' && (p.type === 'select' || p.type === 'status'));
      const num = parseInt(plain(status?.[1]) || '', 10);
      if (!(num >= 6 && num <= 11)) continue;
      const id = driveId(fieldsOf(page).raw?.[2]);
      if (id && !ids.includes(id)) ids.push(id);
    }
  }
  let opened = 0;
  for (let i = 0; i < ids.length; i += RAW_SHARE_BATCH) {
    if (late()) break;
    const done = await Promise.all(ids.slice(i, i + RAW_SHARE_BATCH).map((id) => share(id, 'reader').catch(() => false)));
    opened += done.filter(Boolean).length;
  }
  return opened;
}

// Called from the heartbeat
export async function runDriveFolders() {
  if (!process.env.N8N_DRIVE_WEBHOOK || !rootFolderId()) return { skipped: 'Drive not set up' };
  const errors = [];
  const todo = (await cardsNeedingFolders(errors)).slice(0, MAX_PER_RUN);
  const made = [];
  for (const c of todo) {
    // The board snapshot can be up to ~10 minutes old (CDN stale-while-revalidate, per-instance copies), so a card
    // whose links were written a tick ago still looked empty and its "Drive folders ready" post went to Discord a
    // second time (AI Learns · CLADUE ANIMATIONS at 22:05 and 22:15 UTC, Nov 21). Read the card itself first.
    try {
      const live = await notion('GET', `/pages/${c.page.id}`);
      if (!stillNeedsFolders(c, live)) continue;
    } catch { /* card unreadable: fall through and let makeVideoFolders report it */ }
    try { const m = await makeVideoFolders(c); if (!m?.noParent) made.push(m); } catch (e) { errors.push(`${c.creator} · ${c.title}: ${String(e.message).slice(0, 150)}`); }
  }
  if (made.length) clearCache();
  // one AGENT LOG line per run that did something, so the Flow tab can show this automation's health
  if (made.length || errors.length) {
    const rt = (x) => [{ type: 'text', text: { content: String(x).slice(0, 1900) } }];
    try {
      await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: DS.agentLog }, properties: {
        Event: { title: rt(made.length ? `Drive folders: ${made.map((m) => m.title).join(', ')}`.slice(0, 120) : 'Drive folders failed') },
        Time: { date: { start: new Date().toISOString() } }, Area: { select: { name: 'Drive' } },
        Outcome: { select: { name: errors.length && !made.length ? 'Error' : 'Rule' } }, Source: { select: { name: 'Schedule' } },
        Model: { select: { name: 'None' } }, Details: { rich_text: rt([...made.map((m) => `${m.creator} · ${m.title}: ${m.rawOnly ? 'Raw Footage link added ' + m.folder : m.edited}`), ...errors].join('\n')) },
      } });
    } catch { /* logging is best-effort */ }
  }
  return { made, errors };
}


// Videos inside a Drive folder (hook versions for trial reels: trial_A, trial_B …), by name, plus the folder's parent
// so the board card that holds the parent "Edited Videos" link can be found (Harsh, Nov 30)
export async function folderVideos(folderId) {
  const query = encodeURIComponent(`'${folderId}' in parents and mimeType contains 'video/' and trashed=false`);
  const [r, meta] = await Promise.all([
    drive('GET', `/files?q=${query}&fields=files(id,name,mimeType,size)&orderBy=name&pageSize=50&${ALL}`),
    drive('GET', `/files/${folderId}?fields=id,name,parents&${ALL}`).catch(() => ({})),
  ]);
  return { name: meta.name || '', parents: meta.parents || [], files: (r.files || []).sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true })) };
}
// Anyone with the link can view, so Zernio can fetch the video
export async function shareFileForPosting(id) { return shareAnyone(id, 'reader'); }
