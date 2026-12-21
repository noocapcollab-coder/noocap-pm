// Audio-first delivery timeline (Brad, Dec 21: "when I approve an audio, the expected video delivery date would
// automatically update. If I request audio revisions, the timeline would adjust accordingly"). Notion can't stamp a
// date when a select changes, so every heartbeat the PM does it on the boards listed here:
//   Audio = Sent for approval  → Audio Sent = today (if empty)
//   Audio = Approved           → Audio Approved = today
//   Audio = Changes requested  → Audio Revisions +1, Audio Approved cleared, New Audio Due = next working day,
//                                Audio = Revising (so it counts once). Sending new audio = set Sent for approval again.
//   Video Due = the day the editor pressed Start the Edit (EDIT TRACKER Started At, IST) + 3 days (Harsh, Dec 21:
//   "we set the video due from when the editor starts the edit"). Filled once, so a date fixed by hand stays.
//   Status reaches 9- Approval → Video Delivered = today (if empty); On Time compares it with Video Due.
import { notion, plain } from './notion.js';
import { DS } from './tools.js';

export const AUDIO_BOARDS = [{ creator: 'Brad', ds: '28b508e9-9dda-81ba-8d7f-000b84b83fbd' }];
export const VIDEO_DAYS = 3;
const DELIVERED = ['9- Approval Brand/Creator', '10- To Post', '11- Ready', '12- Posted', 'Scheduled'];
export const BEFORE_EDIT = ['Idea Bank', '1- Idea Assigned', '2- Waiting for Brief', '3- Transcript', '4- Script Draft', '4.5- Internal Review', '4.8- Script Changes', '5- Script Approval - Brand/Creator', '6- To Film', '6.5- Ready to Edit'];

// Today in IST as YYYY-MM-DD. Pure given now.
export const istDay = (now = Date.now()) => new Date(now + 5.5 * 36e5).toISOString().slice(0, 10);
// Add working days (Sundays don't count). Pure.
export function addWorkDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  let left = n;
  while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() !== 0) left--; }
  return d.toISOString().slice(0, 10);
}

// What to change on one card. Pure.
export function audioPatch(card, today) {
  const set = {};
  const date = (v) => ({ date: v ? { start: v } : null });
  if (card.audio === 'Sent for approval' && !card.audioSent) set['Audio Sent'] = date(today);
  if (card.audio === 'Approved' && !card.audioApproved) {
    set['Audio Approved'] = date(today);
    set['New Audio Due'] = date(null);
  }
  if (card.audio === 'Changes requested') {
    set['Audio Revisions'] = { number: (Number(card.revisions) || 0) + 1 };
    set['Audio Approved'] = date(null);
    set['New Audio Due'] = date(addWorkDays(today, 1));
    set.Audio = { select: { name: 'Revising' } };
  }
  // A revised audio went out (New Audio Due is only set while changes are pending): sent date moves to today
  if (card.audio === 'Sent for approval' && card.newAudioDue) { set['Audio Sent'] = date(today); set['New Audio Due'] = date(null); }
  // Edit started (from the EDIT TRACKER): due 3 days after that day
  // (cards already with Brad or posted are left alone: their real delivery day is unknown, so On Time would lie)
  if (card.editStarted && !card.videoDue && !DELIVERED.includes(card.status)) set['Video Due'] = date(addDays(istDay(Date.parse(card.editStarted)), VIDEO_DAYS));
  if (DELIVERED.includes(card.status) && !card.delivered && card.videoDue) set['Video Delivered'] = date(today);
  return set;
}

// Plain calendar days. Pure.
export function addDays(day, n) { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

// Board card id → when its edit was started, from EDIT TRACKER rows started in the last 30 days
export async function editStarts(now = Date.now()) {
  const r = await notion('POST', `/data_sources/${DS.tracker}/query`, { page_size: 100, filter: { property: 'Started At', date: { on_or_after: new Date(now - 30 * 864e5).toISOString() } } });
  const m = new Map();
  for (const p of r.results || []) {
    const id = String(plain(p.properties?.['Video ID']) || '').replace(/-/g, '');
    const at = p.properties?.['Started At']?.date?.start;
    if (id && at && (!m.has(id) || at < m.get(id))) m.set(id, at); // first start counts
  }
  return m;
}

const cardOf = (p) => {
  const d = (n) => p.properties?.[n]?.date?.start?.slice(0, 10) || '';
  return { id: p.id, title: plain(p.properties?.VIDEO) || '', status: plain(p.properties?.Status), audio: plain(p.properties?.Audio),
    audioSent: d('Audio Sent'), audioApproved: d('Audio Approved'), newAudioDue: d('New Audio Due'), videoDue: d('Video Due'),
    delivered: d('Video Delivered'), revisions: p.properties?.['Audio Revisions']?.number || 0 };
};

export async function audioFlow({ now = Date.now(), dry = false } = {}) {
  const today = istDay(now);
  const starts = await editStarts(now).catch(() => new Map());
  const out = [];
  for (const b of AUDIO_BOARDS) {
    const r = await notion('POST', `/data_sources/${b.ds}/query`, { page_size: 100, filter: { or: [
      { property: 'Audio', select: { is_not_empty: true } },
      { and: [{ property: 'Video Due', date: { is_not_empty: true } }, { property: 'Video Delivered', date: { is_empty: true } }] },
      { and: [{ property: 'Video Due', date: { is_empty: true } }, { property: 'Status', select: { does_not_equal: 'Archive' } }, { timestamp: 'last_edited_time', last_edited_time: { past_month: {} } }] },
    ] } });
    for (const p of r.results || []) {
      const c = cardOf(p);
      c.editStarted = starts.get(p.id.replace(/-/g, '')) || '';
      const set = audioPatch(c, today);
      if (!Object.keys(set).length) continue;
      if (!dry) await notion('PATCH', `/pages/${c.id}`, { properties: set });
      out.push(`${b.creator} · ${c.title}: ${Object.keys(set).join(', ')}`);
    }
  }
  return out;
}
