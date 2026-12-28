// The editors' videos (Frame.io link, editor, status). Since 26 Oct 2026 every video lives in EDIT TRACKER, from the
// moment it's assigned until it's posted, with one Discord thread per video. Videos handed off before that still live
// in Video Intake, so every lookup reads EDIT TRACKER first and Video Intake second, and writes go to whichever row
// was found (both databases use the same column names). The editor bot messages editors when a row's Status changes
// (Changes = revise, To Post = render the CTAs for the other platforms), so the PM only has to set the right Status
// and write the brand's feedback on the row.
import { notion, plain } from './notion.js';
import { DS } from './tools.js';
import { noMoney } from './brain.js';

const INTAKE_CREATOR = { valeri: 'Valerie', emtech: 'EmTech', 'david iya': 'David', nicole: 'NICOLE', 'nicole mccain': 'NICOLE' };
export const intakeCreator = (c) => INTAKE_CREATOR[String(c || '').toLowerCase()] || c;
// EDIT TRACKER spells two creators differently from Video Intake
const TRACKER_CREATOR = { valeri: 'Valerie', emtech: 'EmTech', 'david iya': 'David', nicole: 'Nicole', 'nicole mccain': 'Nicole', dymtro: 'Dmytro' };
export const trackerCreator = (c) => TRACKER_CREATOR[String(c || '').toLowerCase()] || c;
// A row's Creator (either database's spelling) against a deal or board creator
export const sameVideoCreator = (rowCreator, creator) => {
  const r = String(rowCreator || '').toLowerCase();
  return !!r && (r === String(intakeCreator(creator) || '').toLowerCase() || r === String(trackerCreator(creator) || '').toLowerCase());
};

// Query both video databases. `filterFor(creatorName)` builds the filter with that database's spelling of the creator
// (or ignore the argument). EDIT TRACKER rows come first. A database that can't be read is skipped, so a missing
// share on one never hides the other.
async function queryVideoRows(filterFor, creator, { pageSize = 50, sorts = [{ timestamp: 'created_time', direction: 'descending' }] } = {}) {
  const run = (ds, name) => notion('POST', `/data_sources/${ds}/query`, { page_size: pageSize, filter: filterFor(name), sorts }).then((r) => r.results || []);
  const [t, i] = await Promise.all([
    run(DS.tracker, trackerCreator(creator)).catch(() => []),
    run(DS.intake, intakeCreator(creator)).catch(() => []),
  ]);
  return [...t, ...i];
}
const byCreator = (name) => ({ property: 'Creator', select: { equals: name } });
const notPosted = { property: 'Status', select: { does_not_equal: 'Posted' } };
// Every video not posted yet, in both databases
export const openVideoRows = () => queryVideoRows(() => notPosted, null, { pageSize: 100 });
const normBrand = (s) => String(s || '').toLowerCase().replace(/\b(ai|inc|llc|ltd|app|the|team|io|hq)\b/g, '').replace(/[^a-z0-9]+/g, '');
const rt = (s) => [{ type: 'text', text: { content: String(s || '').slice(0, 1900) } }];

export function readIntake(p) {
  const get = (n) => plain(p.properties?.[n]);
  const ds = String(p.parent?.data_source_id || '').replace(/-/g, '');
  return { id: p.id, url: p.url, source: ds && ds === DS.tracker.replace(/-/g, '') ? 'tracker' : 'intake', title: get('Video Title') || '', status: get('Status') || '', frame: get('Frame.io Link') || null, videoId: String(get('Video ID') || '').replace(/-/g, '') || null, editor: get('Editor') || null, revisions: Number(get('Revisions') || 0), changesAt: get('Changes Requested At') || null, brandChangesAt: get('Brand Changes At') || null, created: p.created_time };
}

// Does a Video Intake title name this brand? The full name ("ZenBusiness × Lindsay"), or a short form of it the team
// used for the videos ("ZEN UGC 1", "Dreamina 2"): a word of at least 3 letters the brand name starts with
const GENERIC = new Set(['ugc', 'video', 'videos', 'new', 'the', 'long', 'short', 'reel', 'reels', 'form', 'sponsor', 'cut', 'final', 'draft', 'part', 'and']);
export function titleNamesBrand(title, brand) {
  const b = normBrand(brand);
  if (!b || b.length < 3) return false;
  if (normBrand(title).includes(b)) return true;
  return String(title || '').toLowerCase().split(/[^a-z0-9]+/).some((w) => w.length >= 3 && !GENERIC.has(w) && !/^\d+$/.test(w) && b.startsWith(w));
}

// Every open (not posted) Video Intake row for this deal's brand and creator, newest first. A deal with several
// videos (ZEN UGC 1, 2, 3) has several rows.
export async function findIntakeRows(deal) {
  if (!normBrand(deal.brand) || !deal.creator) return [];
  const rows = await queryVideoRows((c) => ({ and: [byCreator(c), notPosted] }), deal.creator);
  return rows.map(readIntake).filter((r) => titleNamesBrand(r.title, deal.brand));
}

// The sponsor video in Video Intake for this deal: same creator, SPONSOR, title mentions the brand, not posted yet
export async function findIntakeRow(deal) {
  const b = normBrand(deal.brand);
  if (!b || !deal.creator) return null;
  const open = await findIntakeRows(deal).catch(() => []);
  if (open[0]) return open[0];
  const rows = (await queryVideoRows((c) => ({ and: [byCreator(c), notPosted] }), deal.creator)).map(readIntake).filter((r) => normBrand(r.title).includes(b));
  if (rows[0]) return rows[0];
  // The brand is asking for changes on a video already marked Posted (marked too early, or the brand reopened it):
  // the latest row for this brand edited in the last 3 weeks goes back to the editor
  const old = await queryVideoRows((c) => ({ and: [byCreator(c), { property: 'Status', select: { equals: 'Posted' } }, { timestamp: 'last_edited_time', last_edited_time: { on_or_after: new Date(Date.now() - 21 * 864e5).toISOString() } }] }), deal.creator, { pageSize: 20, sorts: [{ timestamp: 'last_edited_time', direction: 'descending' }] });
  return old.map(readIntake).find((r) => titleNamesBrand(r.title, deal.brand)) || null;
}

// Same, when there's no deal yet: match on brand (and creator if known) across all SPONSOR rows not posted yet.
// Only returns a row when exactly one matches.
export async function findIntakeRowByBrand(brand, creator) {
  const b = normBrand(brand);
  if (!b || b.length < 3) return null;
  const pages = await queryVideoRows((c) => ({ and: [notPosted, { property: 'TYPE', select: { equals: 'SPONSOR' } }, ...(creator ? [byCreator(c)] : [])] }), creator, { pageSize: 100 });
  const rows = pages.map((p) => ({ ...readIntake(p), creator: plain(p.properties?.Creator) })).filter((r) => titleNamesBrand(r.title, brand));
  return rows.length === 1 ? rows[0] : null;
}

// Screenshots the brand attached to their feedback (real images only: no tiny signature logos), uploaded to Notion
async function feedbackImages(atts) {
  // Small images from a brand email are mostly signature icons, so they are skipped; an image Harsh sent on purpose
  // (keep: true) always goes, however small (a logo the editor must use: Virash x Brad, Nov 18)
  const imgs = (atts || []).filter((a) => /^image\//i.test(a.mimeType || '') && a.data && (a.keep || Buffer.byteLength(a.data, 'base64') > 15000)).slice(0, 6);
  if (!imgs.length) return [];
  const { uploadToNotion } = await import('./briefs.js');
  const ids = [];
  for (const a of imgs) { const id = await uploadToNotion(a).catch(() => null); if (id) ids.push(id); }
  return ids;
}

export function cleanApprovalNote(note) {
  const t = String(note ?? '').trim();
  if (/^(null|none|n\/a|na|undefined|no note|-)?$/i.test(t)) return '';
  // The note rides in the editor's APPROVED alert on Discord, so no money goes in (rule 24). A line about the invoice,
  // billing or an amount is dropped whole, and any amount left elsewhere becomes [amount] (Renoise x Chris, Dec 28:
  // "Asked for Reel link, 30-day partnership ad code, and USD 1,000 invoice billed to YouWare HK Limited" reached
  // Prateek's APPROVED alert; night check)
  const MONEY_LINE = /\binvoic|\bbill(?:ed|ing)\b|\bpayments?\b|\bpaid\b|\bfees?\b|\brates?\b|\bbudget\b|(?:US\$|USD|INR|₹|€|£|\$)\s?\d|\d[\d,.]*\s?(?:USD|dollars?)\b/i;
  const parts = t.split(/(<br\s*\/?>|\n)/i);
  const kept = [];
  for (let i = 0; i < parts.length; i += 2) {
    if (!parts[i].trim() || MONEY_LINE.test(parts[i])) continue;
    kept.push(noMoney(parts[i]).trim());
  }
  return kept.join('<br />');
}

export async function setIntake(row, status, { feedback, bumpRevision = false, images, note } = {}) {
  // One line per change, whatever shape the AI gave (a string is one line, never split into letters)
  if (feedback) feedback = [].concat(...[].concat(feedback).map((f) => (Array.isArray(f) ? f : [f]))).map((f) => String(f ?? '').trim()).filter(Boolean);
  const now = new Date().toISOString();
  const props = { Status: { select: { name: status } } };
  // Changes Requested At is NOT stamped here: the n8n EDIT TRACKER watcher only sends the editor's "CHANGES REQUESTED"
  // alert (with the real @tag) while that field is empty, and stamps it itself after posting. Stamping it here made
  // the watcher skip every brand-email change round (CapCut x ChatGPT, Nov 4).
  if (status === 'Changes') await moveCardToChanges({ ...row, creator: row.creator || '' }).catch(() => null);
  if (status === 'To Post') props['Approved At'] = { date: { start: now } };
  // What the brand said with its approval (a promo code, which version, a date) rides in the editor's APPROVED alert
  // (Harsh, Nov 26: Manyfast x Duncan's DUNCAN30 code and "is Final V4 the one?" never reached Prabal)
  // The reader sometimes writes the word "null" for no note (POLAR - 2, Dec 3: Approval Note "null" rode in Prabal's
  // APPROVED alert; morning check Dec 4)
  note = cleanApprovalNote(note);
  if (status === 'To Post' && note && row.source !== 'intake') props['Approval Note'] = { rich_text: [{ type: 'text', text: { content: String(note).slice(0, 1900) } }] };
  if (bumpRevision) props.Revisions = { number: row.revisions + 1 };
  // Our own stamp of each brand change round (the watcher's "Changes Requested At" only holds the FIRST round): the
  // revised cut after round 2 was taken for a repeat of the round-1 email and never sent (Dreamina × Chris, Nov 16)
  if (status === 'Changes') { await ensureBrandChangesField(); props['Brand Changes At'] = { date: { start: now } }; }
  // The brand's changes also go in a "Brand Feedback" field, and the heartbeat posts them into the editor's Discord
  // thread ("Changes — <title>") once the editor bot has opened it (see lib/editorthreads.js)
  if (status === 'Changes' && feedback && feedback.length && process.env.DISCORD_BOT_TOKEN) {
    await ensureFeedbackFields();
    // every note, not just the first line: the editor's alert is built from this field
    { const all = feedback.filter(Boolean).join('\n'); const parts = []; for (let i = 0; i < Math.min(all.length, 5700); i += 1900) parts.push({ type: 'text', text: { content: all.slice(i, i + 1900) } }); props['Brand Feedback'] = { rich_text: parts.length ? parts : rt('') }; }
    props['Feedback Posted'] = { checkbox: false };
  }
  await notion('PATCH', `/pages/${row.id}`, { properties: props });
  if (feedback && feedback.length) {
    const kids = feedback.filter(Boolean).slice(0, 40).map((l) => ({ object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: rt(l) } }));
    // The brand's screenshots go under the same heading, so the editor's Discord post can carry them too
    const pics = status === 'Changes' ? await feedbackImages(images).catch(() => []) : [];
    await notion('PATCH', `/blocks/${row.id}/children`, { children: [
      { object: 'block', type: 'heading_3', heading_3: { rich_text: rt(`Brand feedback · round ${row.revisions + 1} · ${now.slice(0, 10)}`) } },
      ...kids,
      ...pics.map((id) => ({ object: 'block', type: 'image', image: { type: 'file_upload', file_upload: { id } } })),
    ] });
  }
}

let brandChangesField = false;
export async function ensureBrandChangesField() {
  if (brandChangesField) return;
  brandChangesField = true;
  for (const ds of [DS.tracker, DS.intake]) await notion('PATCH', `/data_sources/${ds}`, { properties: { 'Brand Changes At': { date: {} } } }).catch(() => {});
}

let fieldsDone = false;
// EDIT TRACKER was created with both fields; this only adds them to Video Intake if they're missing
export async function ensureFeedbackFields() {
  if (fieldsDone) return;
  fieldsDone = true;
  await notion('PATCH', `/data_sources/${DS.intake}`, { properties: { 'Brand Feedback': { rich_text: {} }, 'Feedback Posted': { checkbox: {} } } }).catch(() => {});
}

// The editor bot marks a Video Intake row To Post / Posted ("approved, render the CTAs" → "done"), but the card on
// the creator's board can be left behind at In Edit / Changes / Approval. Every heartbeat, cards whose Intake row
// has reached To Post or Posted in the last 3 days move to "10- To Post" so the board and dashboard catch up.
// Only cards still in 7–9 move: a card already at To Post, Ready, Posted or Scheduled is never touched.
const BOARD_OF = { valerie: 'Valeri', david: 'David Iya', nicole: 'Nicole', emtech: 'Emtech' };
// Only Intake "Posted" counts: that is set when the editor types done in the To Post thread (CTAs rendered).
// Intake "To Post" only means ops approved the cut and the editor still has the CTAs to do, so the card stays put.
export const INTAKE_DONE_STATUS = 'Posted';
// The one board card an Intake row should move, or null (none, or more than one could match)
// A row that names its card (Video ID) moves that card only, never one with a similar name: when Runway AI x Chris went to
// Posted on Dec 23 its own card was already at 10, so "Runway AI x Chris #2" matched by name and jumped from In Edit to
// To Post before the brand had seen it (Harsh, Dec 28). Names are only used for rows that name no card.
export function cardToMove(row, videos, boards, statuses = [7, 8, 9]) {
  const own = row.videoId && videos.find((v) => String(v.id || '').replace(/-/g, '') === String(row.videoId).replace(/-/g, ''));
  if (own) {
    const b = boards.find((x) => x.creator === own.creator);
    return b && statuses.includes(parseInt(String(own.status || ''), 10)) ? { card: own, board: b } : null;
  }
  if (row.videoId) return null;
  const c = String(row.creator || '').toLowerCase();
  const board = boards.find((b) => b.creator.toLowerCase() === (BOARD_OF[c] || row.creator || '').toLowerCase());
  const key = normBrand(row.title);
  if (!board || key.length < 3) return null;
  const num = (s) => parseInt(String(s || ''), 10);
  const cards = videos.filter((v) => v.creator === board.creator && statuses.includes(num(v.status)) && (normBrand(v.title).includes(key) || key.includes(normBrand(v.title))));
  return cards.length === 1 ? { card: cards[0], board } : null;
}
// Set a creator board card to the board's status option with this number (the boards name them "9- Approval Brand/Creator")
async function setCardNumber(v, board, n) {
  const { schemaOf, findProp } = await import('./actions.js');
  const num = (s) => parseInt(String(s || ''), 10);
  const schema = await schemaOf(board.ds);
  const found = findProp(schema, 'status');
  const opt = (found?.[1].status?.options || found?.[1].select?.options || []).find((o) => num(o.name) === n);
  if (!opt) return null;
  await notion('PATCH', `/pages/${v.id}`, { properties: { [found[0]]: found[1].type === 'status' ? { status: { name: opt.name } } : { select: { name: opt.name } } } });
  return opt.name;
}
// Move one board page, found by its id, to the status option numbered `to`, only from `from`. Reads the page's own
// board schema, so it works for boards that are not in BOARDS. Returns a log line, or null. Never throws.
export async function moveCardById(pageId, to, from) {
  try {
    const num = (s) => parseInt(String(s || ''), 10);
    const page = await notion('GET', `/pages/${pageId}`);
    if (page.archived || page.in_trash) return null;
    const statusEntry = Object.entries(page.properties || {}).find(([k, v]) => k === 'Status' && (v.type === 'status' || v.type === 'select'));
    if (!statusEntry) return null;
    const [key, prop] = statusEntry;
    const cur = prop.status?.name || prop.select?.name || '';
    if (!from.includes(num(cur))) return null;
    const ds = page.parent?.data_source_id;
    if (!ds) return null;
    const schema = await notion('GET', `/data_sources/${ds}`);
    const def = schema.properties?.[key];
    const opt = (def?.status?.options || def?.select?.options || []).find((o) => num(o.name) === to);
    if (!opt) return null;
    await notion('PATCH', `/pages/${page.id}`, { properties: { [key]: prop.type === 'status' ? { status: { name: opt.name } } : { select: { name: opt.name } } } });
    const title = Object.values(page.properties).find((v) => v.type === 'title')?.title?.map((t) => t.plain_text).join('') || 'card';
    return `${title}: ${cur} → ${opt.name}`;
  } catch (e) { console.error('moveCardById', e.message); return null; }
}
// A cut went to the brand: the creator's board card moves to "9- Approval Brand/Creator" (only forward, from 6-8).
// Never throws; returns a line for the log, or null when there is no single card to move.
export const WITH_BRAND_NUMBER = 9;
// Move a tracker row's board card to status number `to`, only from the statuses in `from` (never backwards by
// accident). The tracker row names its card exactly (Video ID); title matching is only the fallback. Never throws.
export async function moveCardFor(row, to, from) {
  try {
    const { BOARDS, allVideos } = await import('./tools.js');
    const { videos } = await allVideos();
    const num = (s) => parseInt(String(s || ''), 10);
    const byId = row.videoId && videos.find((v) => String(v.id || '').replace(/-/g, '') === row.videoId);
    const hit = byId ? (from.includes(num(byId.status)) ? { card: byId, board: BOARDS.find((b) => b.creator === byId.creator) } : null) : cardToMove(row, videos, BOARDS, from);
    if (!hit || !hit.board) return null;
    const name = await setCardNumber(hit.card, hit.board, to);
    return name ? `${hit.card.title} (${hit.board.creator}): ${hit.card.status} → ${name}` : null;
  } catch (e) { console.error('moveCardFor', e.message); return null; }
}
// A cut went to the brand: card to 9- Approval Brand/Creator (rule 29)
export const moveCardToBrandApproval = (row) => moveCardFor(row, WITH_BRAND_NUMBER, [6, 7, 8]);
// The brand asked for changes on a cut: card back to 8- Changes (CapCut x ChatGPT stayed on 9 after Alisa's notes, Nov 4)
export const CHANGES_NUMBER = 8;
export const moveCardToChanges = (row) => moveCardFor(row, CHANGES_NUMBER, [7, 9, 10, 11]);
// Safety net for rule 29: every tracker row at With Brand (sent by the PM or set by hand) has its board card at 9
export async function syncBrandApprovalCards() {
  const pages = await queryVideoRows(() => ({ property: 'Status', select: { equals: 'With Brand' } }), null).catch(() => []);
  const moved = [];
  for (const p of pages) {
    const line = await moveCardToBrandApproval({ ...readIntake(p), creator: plain(p.properties?.Creator) });
    if (line) moved.push(line);
  }
  // and every row the brand sent back for changes has its card at 8- Changes
  const changes = await queryVideoRows(() => ({ property: 'Status', select: { equals: 'Changes' } }), null).catch(() => []);
  for (const p of changes) {
    const line = await moveCardToChanges({ ...readIntake(p), creator: plain(p.properties?.Creator) });
    if (line) moved.push(line);
  }
  return moved;
}
export async function syncCardsFromIntake() {
  const { BOARDS, allVideos } = await import('./tools.js');
  const { schemaOf, findProp } = await import('./actions.js');
  const pages = await queryVideoRows(() => ({ and: [{ property: 'Status', select: { equals: INTAKE_DONE_STATUS } }, { timestamp: 'last_edited_time', last_edited_time: { on_or_after: new Date(Date.now() - 3 * 864e5).toISOString() } }] }), null);
  const rows = pages.map((p) => ({ ...readIntake(p), creator: plain(p.properties?.Creator) }));
  if (!rows.length) return [];
  const { videos } = await allVideos();
  const moved = [];
  for (const r of rows) {
    const hit = cardToMove(r, videos, BOARDS);
    if (!hit) {
      // Boards outside BOARDS (Harsh's own HARSH - NOOCAP IP board) are found by the row's Video ID instead. Dec 3:
      // VIBE CODED APPS got "CTAs rendered, marked as Posted" in Discord but its card stayed at 7- In Edit.
      const line = r.videoId && !videos.some((v) => String(v.id || '').replace(/-/g, '') === r.videoId) ? await moveCardById(r.videoId, 10, [7, 8, 9]) : null;
      if (line) moved.push(line);
      continue; // none, or ambiguous: leave it for a person
    }
    const { card: v, board } = hit;
    const num = (s) => parseInt(String(s || ''), 10);
    const schema = await schemaOf(board.ds);
    const found = findProp(schema, 'status');
    const opt = (found?.[1].status?.options || found?.[1].select?.options || []).find((o) => num(o.name) === 10);
    if (!opt) continue;
    await notion('PATCH', `/pages/${v.id}`, { properties: { [found[0]]: found[1].type === 'status' ? { status: { name: opt.name } } : { select: { name: opt.name } } } });
    moved.push(`${v.title} (${board.creator}): ${v.status} → ${opt.name}`);
  }
  return moved;
}

// Late images (see postLateImages): skip when this row already got images around the time the email was handled,
// else save them under their own heading and return their file URLs for Discord
export async function addLateImages(row, atts, label, handledAt) {
  const r = await notion('GET', `/blocks/${row.id}/children?page_size=100`);
  const t0 = Date.parse(handledAt || 0);
  const already = (r.results || []).some((b) => b.type === 'image' && Math.abs(Date.parse(b.created_time) - t0) < 15 * 60e3);
  if (already) return [];
  const ids = await feedbackImages(atts).catch(() => []);
  if (!ids.length) return [];
  await notion('PATCH', `/blocks/${row.id}/children`, { children: [
    { object: 'block', type: 'heading_3', heading_3: { rich_text: rt(`Brand images · ${label}`) } },
    ...ids.map((id) => ({ object: 'block', type: 'image', image: { type: 'file_upload', file_upload: { id } } })),
  ] });
  const after = await notion('GET', `/blocks/${row.id}/children?page_size=100`);
  return (after.results || []).filter((b) => b.type === 'image').slice(-ids.length).map((b) => b.image?.file?.url || b.image?.external?.url).filter(Boolean);
}

// "Script to Brand" on the creator's board card (Harsh, Nov 24): the day the script went to the brand, so the card shows
// it without opening the deal. The card's own "Send to Script Writer: Sent ✓" is the script writer's hand-off, not this.
// The date field is added to the card's board the first time it's needed. Returns the day set, or null.
export async function stampScriptToBrand(cardRef, day) {
  const id = (String(cardRef || '').match(/[0-9a-f]{32}/i) || [String(cardRef || '').replace(/-/g, '')])[0];
  if (!/^[0-9a-f]{32}$/i.test(id) || !day) return null;
  try {
    const page = await notion('GET', `/pages/${id}`);
    const ds = page.parent?.data_source_id;
    if (!ds) return null;
    if (!page.properties?.['Script to Brand']) await notion('PATCH', `/data_sources/${ds}`, { properties: { 'Script to Brand': { date: {} } } });
    await notion('PATCH', `/pages/${id}`, { properties: { 'Script to Brand': { date: { start: String(day).slice(0, 10) } } } });
    return String(day).slice(0, 10);
  } catch (e) { console.error('Script to Brand', e.message); return null; }
}
