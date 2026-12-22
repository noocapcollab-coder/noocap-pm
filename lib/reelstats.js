// How many reference videos were added to the creators' boards from WhatsApp (Harsh, Dec 22: "if someone asks how many
// videos did we add today, or per client, we should be able to show it"). Every add is logged in AGENT LOG
// (Area "Reel intake", lib/reelintake.js). Days before that log started are read from the "✅ ..." replies the PM sent
// in the WhatsApp chats (PM CHATS), so the answer goes back as far as those chats do.
import { notion, queryAll } from './notion.js';
const AGENT_LOG = '4215bfda-0191-4e77-a40b-4c2d8b6e0d70';
import { CHATS_DS } from './chats.js';

export const AREA = 'Reel intake';
const istDay = (iso) => new Date(Date.parse(iso) + 5.5 * 36e5).toISOString().slice(0, 10);

// One "✅" line of a reel-done reply -> { kind, title }. Pure.
export function parseDoneLine(line) {
  const t = String(line || '');
  if (!/^✅/.test(t.trim())) return null;
  const title = (t.match(/"([^"]+)"/) || [])[1];
  if (!title) return null;
  return { kind: /carousel/i.test(t.split('"')[0]) ? 'carousel' : 'reel', title };
}

// Reel-done messages from a WhatsApp chat's saved messages -> items. Pure.
export function itemsFromChat(messages = [], who = '') {
  const out = [];
  for (const m of messages) {
    if (m.meta !== 'reel-done' || !m.creator || !m.at) continue;
    for (const line of String(m.content || '').split('\n')) {
      const p = parseDoneLine(line);
      if (p) out.push({ creator: m.creator, title: p.title, kind: p.kind, at: m.at, by: who });
    }
  }
  return out;
}

// Items -> counts per day and per creator, inside [from, to] (IST days). Same creator + title counted once. Pure.
export function summarize(items, { from, to, creator, kind } = {}) {
  const seen = new Set();
  const list = [];
  for (const x of items.sort((a, b) => String(a.at).localeCompare(String(b.at)))) {
    const day = istDay(x.at);
    if ((from && day < from) || (to && day > to)) continue;
    if (creator && String(x.creator).toLowerCase() !== String(creator).toLowerCase()) continue;
    if (kind && x.kind !== kind) continue;
    const key = `${String(x.creator).toLowerCase()}|${String(x.title).toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ ...x, day });
  }
  const byCreator = {};
  const byDay = {};
  for (const x of list) {
    const c = (byCreator[x.creator] ||= { reels: 0, carousels: 0, titles: [] });
    c[x.kind === 'carousel' ? 'carousels' : 'reels']++;
    c.titles.push(`${x.day} · ${x.kind} · ${x.title}`);
    byDay[x.day] = (byDay[x.day] || 0) + 1;
  }
  return { total: list.length, by_creator: byCreator, by_day: byDay };
}

export async function reelsAdded({ from, to, creator, kind } = {}) {
  const today = istDay(new Date().toISOString());
  const f = /^\d{4}-\d{2}-\d{2}$/.test(String(from || '')) ? from : today;
  const t = /^\d{4}-\d{2}-\d{2}$/.test(String(to || '')) ? to : today;
  const items = [];
  // the log (from Dec 22)
  const rows = await queryAll(AGENT_LOG, { and: [{ property: 'Area', select: { equals: AREA } }, { property: 'Time', date: { on_or_after: `${f}T00:00:00+05:30` } }] }, { maxPages: 50 }).catch(() => []);
  for (const r of rows) {
    const d = (r.properties?.Details?.rich_text || []).map((x) => x.plain_text).join('');
    const get = (k) => (d.match(new RegExp(`${k}=([^|]*)`)) || [])[1]?.trim() || '';
    items.push({ creator: get('creator'), title: get('title'), kind: get('kind') || 'reel', at: r.properties?.Time?.date?.start || r.created_time, by: get('from') });
  }
  // the WhatsApp chats, for days before the log
  const chats = await notion('POST', `/data_sources/${CHATS_DS}/query`, { page_size: 20, filter: { property: 'Channel', select: { equals: 'WhatsApp' } } }).catch(() => ({ results: [] }));
  for (const p of chats.results || []) {
    try {
      const raw = (p.properties?.Data?.rich_text || []).map((x) => x.plain_text).join('');
      const who = (p.properties?.Title?.title || []).map((x) => x.plain_text).join('').replace(/^WhatsApp\s*·\s*/i, '');
      items.push(...itemsFromChat(JSON.parse(raw || '[]'), who));
    } catch { /* unreadable chat */ }
  }
  const s = summarize(items, { from: f, to: t, creator, kind });
  return { from: f, to: t, ...s, reply: formatAdded(s, f === t && f === today ? 'today' : f === t ? `on ${f}` : `from ${f} to ${t}`), note: 'Send "reply" to the person as it is. ' + 'Videos added to creator boards by sharing reel or carousel links on WhatsApp (filled NA slots and new cards). Duplicates are not counted.' };
}

// A question about videos added from WhatsApp ("how many videos did we add today", "reels added for Lindsay this
// week", "what did Pratham add yesterday"). Pure.
export function addedQuestion(text) {
  const t = String(text || '').toLowerCase();
  if (/https?:\/\//.test(t)) return false;
  if (!/\b(add|adds|added|adding)\b/.test(t)) return false;
  // "how many added today?", "what did we add for lindsay", "list today's adds", typos like "carsouels" (Dec 22)
  return /\b(how many|how much|what|which|list|show|count|total)\b/.test(t) || /\b(vid\w*|reels?|car\w*s\w*l\w*|cards?)\b/.test(t);
}

// "carsouels" / "carousels" / "reels" in the question: only that kind is listed. Pure.
export function kindAsked(text) {
  const t = String(text || '').toLowerCase();
  if (/\bcar\w*s\w*l\w*\b/.test(t) && !/\breels?\b/.test(t)) return 'carousel';
  if (/\breels?\b/.test(t) && !/\bcar\w*s\w*l\w*\b/.test(t)) return 'reel';
  return '';
}

// The days a question asks about, as IST days. Pure. Understands today, yesterday, this week/month, a day of the
// month ("22nd", "on 21", "21 dec", "dec 21", "21/12"), a weekday ("monday", "tuesday 22nd"), and a range between two
// of those ("21st to 22nd", "from monday to today"). A day still to come this month means last month (Dec 23).
export function rangeFor(text, today) {
  const t = String(text || '').toLowerCase();
  const shift = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const nice = (d) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1][0].toUpperCase()}${MONTHS[Number(d.slice(5, 7)) - 1].slice(1)}`;
  const dayOf = (n, mon) => {
    let y = Number(today.slice(0, 4));
    let m = mon != null ? mon : Number(today.slice(5, 7)) - 1;
    let d = `${y}-${String(m + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
    if (d > today) { if (mon != null) y -= 1; else { m -= 1; if (m < 0) { m = 11; y -= 1; } } d = `${y}-${String(m + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`; }
    return d;
  };
  const weekday = (name) => { const want = DAYS.indexOf(name); const now = new Date(`${today}T00:00:00Z`).getUTCDay(); return shift(today, -((now - want + 7) % 7)); };
  // every day mentioned, in order
  const found = [];
  const re = new RegExp(`\\b(today|yesterday|${DAYS.join('|')})\\b|\\b(\\d{1,2})\\s*(?:st|nd|rd|th)?(?:\\s*(?:of\\s+)?(${MONTHS.join('|')})[a-z]*)?\\b|\\b(${MONTHS.join('|')})[a-z]*\\s+(\\d{1,2})\\b|\\b(\\d{1,2})\\/(\\d{1,2})\\b`, 'g');
  let m;
  while ((m = re.exec(t))) {
    if (m[1] === 'today') found.push({ at: m.index, d: today });
    else if (m[1] === 'yesterday') found.push({ at: m.index, d: shift(today, -1) });
    else if (m[1]) {
      // "tuesday 22nd": the number that follows wins, the weekday only confirms it
      const after = t.slice(m.index + m[0].length).match(/^\s*,?\s*(\d{1,2})\s*(st|nd|rd|th)?\b/);
      if (!after) found.push({ at: m.index, d: weekday(m[1]) });
    }
    else if (m[2] && Number(m[2]) >= 1 && Number(m[2]) <= 31 && (m[3] || /(st|nd|rd|th)/.test(m[0]) || /\b(on|from|to|till|until|and|for)\s*$/.test(t.slice(0, m.index)) || /\b(sun|mon|tues|wednes|thurs|fri|satur)day\s*,?\s*$/.test(t.slice(0, m.index)))) found.push({ at: m.index, d: dayOf(Number(m[2]), m[3] ? MONTHS.indexOf(m[3]) : null) });
    else if (m[4]) found.push({ at: m.index, d: dayOf(Number(m[5]), MONTHS.indexOf(m[4])) });
    else if (m[6] && Number(m[6]) <= 31 && Number(m[7]) <= 12) found.push({ at: m.index, d: dayOf(Number(m[6]), Number(m[7]) - 1) });
  }
  const days = found.map((x) => x.d).filter((d) => d <= today);
  if (days.length >= 2 && /\b(to|till|until|through|-|and|between)\b|\s-\s/.test(t)) {
    const [a, b] = [days[0], days[days.length - 1]].sort();
    return { from: a, to: b, label: `from ${nice(a)} to ${nice(b)}` };
  }
  if (days.length) {
    const d = days[0];
    return { from: d, to: d, label: d === today ? 'today' : d === shift(today, -1) ? 'yesterday' : `on ${DAYS[new Date(`${d}T00:00:00Z`).getUTCDay()][0].toUpperCase()}${DAYS[new Date(`${d}T00:00:00Z`).getUTCDay()].slice(1)} ${nice(d)}` };
  }
  if (/this week|past week|last week|last 7 days|7 days/.test(t)) return { from: shift(today, -6), to: today, label: 'in the last 7 days' };
  if (/this month|last 30 days|30 days/.test(t)) return { from: shift(today, -29), to: today, label: 'in the last 30 days' };
  return { from: today, to: today, label: 'today' };
}

// WhatsApp reply: per client, videos and carousels counted and listed separately, whichever was asked about (Harsh,
// Dec 23: "show the carousels separately and also show the videos"). Pure.
export function formatAdded(s, label = 'today') {
  if (!s.total) return `📥 Nothing was added from WhatsApp ${label}: 0 videos, 0 carousels.`;
  const all = Object.values(s.by_creator);
  const vids = all.reduce((a, c) => a + c.reels, 0);
  const cars = all.reduce((a, c) => a + c.carousels, 0);
  const multiDay = Object.keys(s.by_day).length > 1;
  const lines = [`📥 *Added ${label}*`, `🎬 Videos: *${vids}*`, `🖼️ Carousels: *${cars}*`];
  for (const [creator, c] of Object.entries(s.by_creator).sort((a, b) => (b[1].reels + b[1].carousels) - (a[1].reels + a[1].carousels))) {
    lines.push('', `*${creator}*: ${c.reels} video${c.reels === 1 ? '' : 's'}, ${c.carousels} carousel${c.carousels === 1 ? '' : 's'}`);
    const items = c.titles.map((x) => { const [day, kind, ...rest] = x.split(' · '); return { day, kind, title: rest.join(' · ') }; });
    for (const [kind, head] of [['reel', '🎬 Videos'], ['carousel', '🖼️ Carousels']]) {
      const list = items.filter((x) => x.kind === kind);
      if (!list.length) continue;
      lines.push(`${head} (${list.length})`);
      list.forEach((x, i) => lines.push(`${i + 1}) ${x.title}${multiDay ? ` (${x.day.slice(8)}/${x.day.slice(5, 7)})` : ''}`));
    }
  }
  return lines.join('\n');
}
