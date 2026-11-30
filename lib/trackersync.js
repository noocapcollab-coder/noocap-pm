// A card moved forward on the creator board by hand (Valeri's HINTORA, Nov 28: 9 -> 10- To Post straight on the board)
// left its EDIT TRACKER row on "In Review", because the sync only ran from EDIT TRACKER to the board (Harsh, Dec 1: "if the
// video in edit tracker is on In Review, why on the main dashboard is it on To Post?"). Hourly, a row still waiting for
// the team's check follows its card once the card is at To Post / Ready / Scheduled (row: To Post) or Posted (row: Posted).
import { notion, plain } from './notion.js';
import { DS } from './tools.js';

const WAITING = ['In Review', 'Editor review'];

// Pure. Card status on the creator board -> the EDIT TRACKER status the row should catch up to, or null to leave it.
export function rowStatusForCard(cardStatus, rowStatus) {
  if (!WAITING.includes(String(rowStatus || ''))) return null;
  const s = String(cardStatus || '');
  if (/^12-/.test(s)) return 'Posted';
  if (/^(10|11)-/.test(s) || /^scheduled$/i.test(s)) return 'To Post';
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
    const want = rowStatusForCard(cardStatusOf(card), row.properties?.Status?.select?.name);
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
