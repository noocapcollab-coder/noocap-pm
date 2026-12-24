// A card moved forward on the creator board by hand (Valeri's HINTORA, Nov 28: 9 -> 10- To Post straight on the board)
// left its EDIT TRACKER row on "In Review", because the sync only ran from EDIT TRACKER to the board (Harsh, Dec 1: "if the
// video in edit tracker is on In Review, why on the main dashboard is it on To Post?"). Hourly, a row still waiting for
// the team's check follows its card once the card is at To Post / Ready / Scheduled (row: To Post) or Posted (row: Posted).
import { notion, plain } from './notion.js';
import { DS } from './tools.js';

const WAITING = ['In Review', 'Editor review'];

// Pure. Card status on the creator board -> the EDIT TRACKER status the row should catch up to, or null to leave it.
// A SPONSOR cut the brand has never seen (no Sent To Brand At) never jumps to To Post from a card at 10/11: only the
// brand approves a sponsor video, and To Post sends the editor an APPROVED alert to publish it (Runway AI x Chris #2,
// Dec 24 night check: the card sat at 10 from Video 1's approval, the Video 2 cut went In Review at 10:11 UTC and was
// caught up to To Post a minute later, so the editor was told to post it while Natalie was still asking for the draft).
export function rowStatusForCard(cardStatus, rowStatus, { type = '', sentToBrand = '' } = {}) {
  if (!WAITING.includes(String(rowStatus || ''))) return null;
  const s = String(cardStatus || '');
  if (/^12-/.test(s)) return 'Posted';
  if (/^(10|11)-/.test(s) || /^scheduled$/i.test(s)) {
    if (/^sponsor$/i.test(String(type || '').trim()) && !sentToBrand) return null;
    return 'To Post';
  }
  return null;
}

const cardStatusOf = (p) => p?.properties?.Status?.status?.name || p?.properties?.Status?.select?.name || '';

export async function syncTrackerFromCards({ dry = false } = {}) {
  const r = await notion('POST', `/data_sources/${DS.tracker}/query`, { page_size: 100, filter: { or: WAITING.map((s) => ({ property: 'Status', select: { equals: s } })) } });
  const moved = [];
  for (const row of r.results || []) {
    const vid = plain(row.properties?.['Video ID']).replace(/-/g, '');
    if (!/^[0-9a-f]{32}$/i.test(vid)) continue;
    let card;
    try { card = await notion('GET', `/pages/${vid}`); } catch { continue; }
    const want = rowStatusForCard(cardStatusOf(card), row.properties?.Status?.select?.name, {
      type: row.properties?.TYPE?.select?.name || '',
      sentToBrand: row.properties?.['Sent To Brand At']?.date?.start || '',
    });
    if (!want) continue;
    const title = plain(row.properties?.['Video Title']) || 'Untitled';
    if (!dry) {
      const props = { Status: { select: { name: want } } };
      if (want === 'Posted') props['Posted At'] = { date: { start: new Date().toISOString() } };
      await notion('PATCH', `/pages/${row.id}`, { properties: props }).catch(() => null);
    }
    moved.push(`${title}: ${row.properties?.Status?.select?.name} -> ${want} (card at ${cardStatusOf(card)})`);
  }
  return moved;
}

// The card's EDITOR is who edits the video; the EDIT TRACKER row is what the Discord alerts follow. A video handed
// from one editor to another (or reassigned and handed back) left the row on the old name, so the APPROVED message
// went to the wrong editor's thread (Harsh, Dec 5: Apple Design x Suleiman, card on Prabal, row on Prateek; Prateek
// got the approval and Prabal had to ask). Hourly, an open row takes the card's editor; its old threads are cleared
// so the next alert opens a thread in the right editor's channel, and an approval that went to the wrong editor
// is sent again.
const EDITOR_OPTIONS = ['Parvez', 'Sumith', 'Utsav', 'Vicky', 'Prabal', 'Abhishek', 'PRATEEK'];
export function rowEditorFor(cardEditor) {
  const c = String(cardEditor || '').trim().toLowerCase();
  return EDITOR_OPTIONS.find((o) => o.toLowerCase() === c) || null;
}

export async function syncTrackerEditors({ dry = false } = {}) {
  const open = ['Assigned', 'Claude running', 'Manual editing', 'Editor review', 'In Review', 'Send to Brand', 'With Brand', 'Changes', 'To Post'];
  const r = await notion('POST', `/data_sources/${DS.tracker}/query`, { page_size: 100, filter: { or: open.map((s) => ({ property: 'Status', select: { equals: s } })) } });
  const moved = [];
  for (const row of r.results || []) {
    const vid = plain(row.properties?.['Video ID']).replace(/-/g, '');
    if (!/^[0-9a-f]{32}$/i.test(vid)) continue;
    let card;
    try { card = await notion('GET', `/pages/${vid}`); } catch { continue; }
    const cp = card?.properties || {};
    const key = Object.keys(cp).find((k) => /^(assigned |video )?editor$/i.test(k.trim()));
    const want = rowEditorFor(key ? (cp[key].select?.name || '') : '');
    const have = row.properties?.Editor?.select?.name || '';
    if (!want || want.toLowerCase() === have.toLowerCase()) continue;
    const title = plain(row.properties?.['Video Title']) || 'Untitled';
    if (!dry) {
      const props = { Editor: { select: { name: want } }, 'Editor Thread ID': { rich_text: [] }, 'Post Thread ID': { rich_text: [] } };
      if (row.properties?.Status?.select?.name === 'To Post') props['Approval Alert At'] = { date: null };
      await notion('PATCH', `/pages/${row.id}`, { properties: props }).catch(() => null);
    }
    moved.push(`${title}: editor ${have || 'none'} -> ${want} (from the card)`);
  }
  return moved;
}


// Pure. A row the brand approved (To Post) whose card is still before To Post (7- In Edit to 9- Approval): the card
// should be at 10. Harsh, Dec 7: POLAR - 2 sat at 9 for three days after Ushni's approval, waiting on the editor's reply.
export function cardBehindApprovedRow(cardStatus, rowStatus) {
  if (String(rowStatus || '') !== 'To Post') return false;
  const n = parseInt(String(cardStatus || ''), 10);
  return Number.isFinite(n) && n >= 7 && n <= 9;
}

// Hourly: every approved row's card is moved up to 10- To Post if it fell behind
export async function syncCardsFromApprovedRows({ dry = false } = {}) {
  const r = await notion('POST', `/data_sources/${DS.tracker}/query`, { page_size: 100, filter: { property: 'Status', select: { equals: 'To Post' } } });
  const moved = [];
  for (const row of r.results || []) {
    const vid = plain(row.properties?.['Video ID']).replace(/-/g, '');
    if (!/^[0-9a-f]{32}$/i.test(vid)) continue;
    let card;
    try { card = await notion('GET', `/pages/${vid}`); } catch { continue; }
    if (card.in_trash || card.archived || !cardBehindApprovedRow(cardStatusOf(card), 'To Post')) continue;
    if (!dry) { try { const { setVideoStatus } = await import('./inbox.js'); if (!(await setVideoStatus(`https://www.notion.so/${vid}`, 10))) continue; } catch { continue; } }
    moved.push(`${plain(row.properties?.['Video Title']) || vid}: card ${cardStatusOf(card)} -> 10- To Post (row already To Post)`);
  }
  return moved;
}
