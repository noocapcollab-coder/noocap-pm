// Editor loop (Harsh, Dec 14: "I don't want to get between this, I want AI and editor to handle this"). Fotor x Chris:
// round-4 brand changes went to Prateek on Dec 9 and sat 5 days with no word, because the old reminders were paused
// (they only ever said "what's the update?"). Now, at every editor stage (assigned, editing, changes, CTAs):
//   (Dec 14, later: only videos the editor started or with changes waiting; first ask 4 working hours in, then at most
//   once a working day; Mon-Sat 9 am - 7 pm IST only. The notes below are the first version.)
//   1. The PM asks once in the video thread for a time ("on it, 6pm" / "tomorrow 2pm"); brand changes come as a numbered
//      checklist the editor ticks by tapping the number reactions.
//   2. The editor's reply is read, the time confirmed back to him, and nothing is said until that time.
//   3. No time after 3 hours: one specific message; then once a day, always in that video's own thread only
//      (Harsh, Dec 14: no #editors-club).
//      His own time passed: one message quoting it with the open items, then once a day.
//      Go-live today or tomorrow and behind: every 3 hours (personal videos only; a sponsored video's go-live is the
//      brand's call, so its editor never sees a date or that push, Harsh Dec 14).
//   4. Harsh is never messaged, except once for a personal video going live today or tomorrow that is still not
//      started 2 working hours after the editor was asked (Dec 19). Nothing in the thread ever repeats word for word.
// All state lives in the thread itself (the PM's own marked messages), so no Notion fields are needed.
import { notion, plain } from './notion.js';
import { DS } from './tools.js';
import { stageOf, goLiveText } from './editornudge.js';

// Off until Harsh has seen the watch-only run: while false, each heartbeat lists what it would send in its report
export const EDITOR_LOOP_LIVE = true; // Harsh, Dec 14: "make it live"

const H = 36e5;
const IST = 5.5 * H;
const KEYCAPS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];

// ---------- pure ----------

// "changes r4", "start", "edit", "cta": the same key for as long as the video stays in that stage and round
// One key per round: a new start or a new change round asks afresh. 'w' keys (Dec 14) leave the first day's asks behind.
export function stageKey(s, since) {
  const day = Number.isFinite(since) ? new Date(since + IST).toISOString().slice(0, 10).replace(/-/g, '') : '';
  return s.stage === 'changes' ? `wchanges r${s.round || 1}` : s.stage === 'start' ? `wstart ${day}`.trim() : `wedit ${day}`.trim();
}

// The brand's notes as checklist items: bullet or numbered lines, else paragraphs (at most 10)
export function checklistItems(feedback) {
  const text = String(feedback || '').replace(/\r/g, '').trim();
  if (!text) return [];
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const bullet = /^(?:[•\-*–]|\d{1,2}[.)])\s+/;
  let items = lines.filter((l) => bullet.test(l)).map((l) => l.replace(bullet, ''));
  if (items.length < 2) items = text.split(/\n\s*\n/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  // The brand's email word for word, one line each (Dec 15): every sentence line is an item; a line that is only links,
  // a pasted picture or the attachments line rides with the item before it, as a pointer to the full notes above
  if (items.length < 2 && lines.length > 1) {
    const extra = (l) => /^(https?:\/\/\S+\s*)+$|^\[(image|screenshot)[^\]]*\]$|^📎/i.test(l);
    const out = [];
    for (const l of lines) {
      if (extra(l) && out.length) { const n = out[out.length - 1]; if (!/\(see the links and files in the notes above\)$/.test(n)) out[out.length - 1] = n + ' (see the links and files in the notes above)'; }
      else if (!extra(l) && !/^(hi|hello|hey|dear)\b.{0,30}[!,.]?$|^(thanks|thank you|best|regards|cheers)\b.{0,40}$/i.test(l)) out.push(l);
    }
    if (out.length >= 2) items = out;
  }
  if (items.length < 2) items = [text.replace(/\s+/g, ' ')];
  if (items.length > 10) items = [...items.slice(0, 9), items.slice(9).join(' · ')];
  return items.map((x) => (x.length > 300 ? x.slice(0, 297) + '…' : x));
}

const istParts = (t) => { const d = new Date(t + IST); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), dow: d.getUTCDay() }; };
const istAt = (base, dayOffset, h, min = 0) => { const p = istParts(base); return Date.UTC(p.y, p.m, p.d + dayOffset, h, min) - IST; };
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

// When the editor says he'll have it, as a timestamp (editors work in IST), or null. "6pm", "by 18:30", "tonight",
// "eod", "tomorrow 2pm", "kal", "in 3 hours", "mon 11am", "15 dec 4pm"
export function parseEta(text, now = Date.now()) {
  const t = ` ${String(text || '').toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ')} `;
  const rel = t.match(/\bin (\d{1,2}|an?|one|two|three|half an?) ?(hours?|hrs?|h|mins?|minutes?)\b/);
  if (rel) {
    const n = /^(a|an|one)$/.test(rel[1]) ? 1 : rel[1] === 'two' ? 2 : rel[1] === 'three' ? 3 : /^half/.test(rel[1]) ? 0.5 : Number(rel[1]);
    return now + n * (/^m/.test(rel[2]) ? 6e4 : H);
  }
  let day = null;
  if (/\b(?:tomorrow|tmrw|tmr|tomm?orow|kal)\b/.test(t)) day = 1;
  else if (/\b(?:today|tonight|aaj|eod|end of (?:the )?day)\b/.test(t)) day = 0;
  else if (/\bday after tomorrow\b/.test(t)) day = 2;
  const wd = t.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/);
  if (day === null && wd) { const diff = (DAYS.indexOf(wd[1]) - istParts(now).dow + 7) % 7; day = diff || 7; }
  const md = t.match(/\b(\d{1,2})(?:st|nd|rd|th)? (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/) || t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})(?:st|nd|rd|th)?\b/);
  let dateBase = null;
  if (md) {
    const [dd, mm] = /^\d/.test(md[1]) ? [Number(md[1]), md[2]] : [Number(md[2]), md[1]];
    const p = istParts(now);
    let y = p.y;
    if (Date.UTC(y, MONTHS.indexOf(mm), dd) < Date.UTC(p.y, p.m, p.d)) y += 1;
    dateBase = Date.UTC(y, MONTHS.indexOf(mm), dd, 0, 0) - IST + 12 * H; // noon that day, IST
  }
  const tm = t.match(/\b(\d{1,2})(?::|\.)(\d{2}) ?(am|pm)?\b/) || t.match(/\b(\d{1,2}) ?(am|pm)\b/) || t.match(/\b(?:by|at|till|until|before|around) (\d{1,2})()(?![\d:.]| ?(?:s|sec|min|hours?|hrs?|days?|videos?|clips?)\b)/);
  let h = null, min = 0;
  if (tm) {
    const hasMin = tm.length === 4;
    h = Number(tm[1]); min = hasMin ? Number(tm[2]) : 0;
    const ap = hasMin ? tm[3] : tm[2];
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    if (!ap && h >= 1 && h <= 8) h += 12; // "by 6" means the evening
    if (h > 23 || min > 59) h = null;
  }
  if (h === null && /\btonight\b/.test(t)) h = 22;
  if (h === null && /\b(?:eod|end of (?:the )?day)\b/.test(t)) h = 21;
  if (h === null && /\bmorning\b/.test(t)) h = 11;
  if (h === null && /\b(?:afternoon)\b/.test(t)) h = 15;
  if (h === null && /\bevening\b/.test(t)) h = 19;
  if (dateBase !== null) return h === null ? dateBase + 9 * H : dateBase - 12 * H + h * H + min * 6e4;
  if (h === null && day === null) return null;
  if (h === null) h = 21; // "tomorrow" alone: end of that day
  let at = istAt(now, day ?? 0, h, min);
  if (day === null && at <= now) at = istAt(now, 1, h, min); // "6pm" said after 6pm means tomorrow
  return at > now - 5 * 6e4 ? at : null;
}

export const niceIst = (t) => new Date(t + IST).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' }).replace(',', '') + ' IST';

// The PM's own marked messages in a thread: "-# PM ask · changes r4" and "-# PM eta · changes r4 · <ms>"
const ASK_RE = /-# PM ask · ([a-z0-9 ]+?)\s*$/m;
const ETA_RE = /-# PM eta · ([a-z0-9 ]+?) · (\d{12,})\s*$/m;
const LIST_RE = /-# PM checklist · ([a-z0-9 ]+?)\s*$/m;

// What the thread says about this stage (messages newest first, as Discord returns them). Pure.
export function threadState(messages, key, { botId = '', editorId = '' } = {}) {
  const msgs = [...(messages || [])].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1)); // oldest first
  const st = { ask: null, eta: null, etaMsg: null, checklist: null, replies: [] };
  for (const m of msgs) {
    const c = String(m.content || '');
    const mine = m.author?.bot && (!botId || m.author.id === botId);
    if (mine && ASK_RE.exec(c)?.[1] === key) { st.ask = m; st.replies = []; }
    else if (mine && ETA_RE.exec(c)?.[1] === key) { const x = ETA_RE.exec(c); st.eta = Number(x[2]); st.etaMsg = m; st.replies = []; }
    else if (mine && LIST_RE.exec(c)?.[1] === key) st.checklist = m;
    else if (st.ask && !m.author?.bot && (!editorId || m.author?.id === editorId)) st.replies.push(m);
  }
  return st;
}

// The checklist numbers nobody but the bot has tapped
export function openItems(checklist, count) {
  if (!checklist) return [];
  const tapped = new Set((checklist.reactions || []).filter((r) => (r.count || 0) >= 2 || (r.count >= 1 && !r.me)).map((r) => r.emoji?.name));
  return KEYCAPS.slice(0, count).map((k, i) => (tapped.has(k) ? null : i + 1)).filter(Boolean);
}
const itemCount = (checklist) => (String(checklist?.content || '').match(/^\s*(?:1️⃣|2️⃣|3️⃣|4️⃣|5️⃣|6️⃣|7️⃣|8️⃣|9️⃣|🔟)/gmu) || []).length;

// Editors work Mon-Sat, 9 am to 7 pm IST (Harsh, Dec 14): reminders go only then, and waiting time counts only then
const WORK_FROM = 9, WORK_TO = 19;
export function inWorkHours(t) {
  const d = new Date(t + IST);
  const h = d.getUTCHours() + d.getUTCMinutes() / 60;
  return d.getUTCDay() !== 0 && h >= WORK_FROM && h < WORK_TO;
}
// Working time between two moments, in ms (Sundays and outside 9-7 IST don't count)
export function workMs(from, to) {
  let ms = 0, t = from;
  while (t < to) {
    const d = new Date(t + IST);
    const day0 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - IST;
    if (d.getUTCDay() !== 0) { const a = Math.max(t, day0 + WORK_FROM * H), b = Math.min(to, day0 + WORK_TO * H); if (b > a) ms += b - a; }
    t = day0 + 24 * H;
  }
  return ms;
}
const FIRST_AFTER = 4 * H; // "after 4 hours: what's the status of this video?" (Harsh, Dec 14)
const AGAIN_AFTER = 10 * H; // then at most once per working day
const EDITING = ['Manual editing', 'Claude running'];

// When the reminder clock starts: Started At for a video being edited, the change time for changes; else NaN
export function sinceOf(row, s) {
  if (s?.stage === 'edit') return EDITING.includes(row.status) ? Date.parse(row.startedAt || '') : NaN;
  if (s?.stage === 'changes') return Number(s.since);
  // Assigned, never started (Harsh, Dec 19: Lindsay's TURN ANY WEBSITE INTO API FOR AGENTS went to Prabal on Dec 18
  // for a Dec 19 go-live and nobody asked about it, because the loop only covered started work). Only a fresh handover
  // counts, so rows left at Assigned after the work was done (the Dec 14 complaint) stay quiet.
  // Started already (Started At set, even if the status didn't move): never nudged to start (Harsh, Dec 19)
  if (s?.stage === 'start' && row.status === 'Assigned' && !row.startedAt) { const t = Number(s.since); return Number.isFinite(t) && Date.now() - t < START_FRESH ? t : NaN; }
  return NaN;
}
const START_FRESH = 3 * 24 * H;
// A row the loop has nothing to say about: an old or already-started row left at Assigned. It is skipped before any
// Discord call (bug hunter, Dec 19: since eec192c2 every Assigned row was read, so the Oct 30 row of '5 Free GitHub Repos
// (1)', whose video thread was deleted, threw Discord 404 Unknown Channel on every heartbeat, 34 times by 07:04 UTC)
export function quietRow(row, s) {
  return s?.stage === 'start' && Number.isNaN(sinceOf(row, s));
}
// A personal video going live today or tomorrow that is still not started this long after the editor was asked:
// Harsh hears once so he can hand it to someone else (the editor alone missed it, Dec 19)
const START_ESCALATE = 2 * H;
export function goLiveDays(row, now = Date.now()) {
  if (!row.goLive) return null;
  return Math.round((Date.parse(String(row.goLive).slice(0, 10)) - Date.parse(new Date(now + IST).toISOString().slice(0, 10))) / 864e5);
}
export function startEscalation({ row, st, now = Date.now() }) {
  if (row.sponsored || row.status !== 'Assigned' || row.startedAt || !st.ask) return false;
  const left = goLiveDays(row, now);
  if (left === null || left > 1) return false;
  return workMs(Date.parse(st.ask.timestamp || now) || now, now) >= START_ESCALATE;
}

// What to do now for one row. Pure. Returns { type, key, text } or null.
// Harsh, Dec 14: editors were chased for videos they had already finished (rows at Assigned or Editor review). Now only
// a video the editor started ("Start the Edit" → Manual editing / Claude running, timed from Started At) or one with
// changes waiting gets reminders: the first 4 working hours after it started, then at most once a working day.
export function decide({ row, s, st, now = Date.now(), items = [] }) {
  if (!s) return null;
  const since = sinceOf(row, s);
  if (!Number.isFinite(since) || now - since > 7 * 24 * H) return null; // not started, or a stale row nobody closed
  const key = stageKey(s, since);
  const name = `**${row.title}**${row.creator ? ` (${row.creator})` : ''}`;
  // A sponsored video goes live whenever the brand approves it: its editor never sees a go-live date (Harsh, Dec 14)
  const liveSay = row.sponsored || !row.goLive ? '' : ` It ${goLiveText(row, now)}.`;
  const what = s.stage === 'changes' ? 'the revised cut' : s.stage === 'start' ? 'it (or start it)' : 'it for review';
  // A time from the editor is confirmed back whenever it comes
  for (const r of [...st.replies].reverse()) {
    const at = parseEta(r.content, Date.parse(r.timestamp || now) || now);
    if (at) return { type: 'eta', key, at, text: `✅ Noted: ${name} by ${niceIst(at)}. I'll leave you to it until then.\n-# PM eta · ${key} · ${at}` };
  }
  if (!inWorkHours(now)) return null;
  if (!st.ask) {
    // Going live today or tomorrow: ask after 2 working hours instead of 4
    const soon = s.stage === 'start' && !row.sponsored && (goLiveDays(row, now) ?? 9) <= 1;
    if (workMs(since, now) < (soon ? 2 * H : FIRST_AFTER)) return null;
    if (s.stage === 'start') return { type: 'ask', key, items: [], text: `📥 ${name} was assigned to you ${niceIst(since)} and isn't started yet.${liveSay}\nOpen the brief and tap *Start the Edit* when you begin, or reply with when you'll start it, e.g. *11am* or *tomorrow 2pm*.\n-# PM ask · ${key}` };
    const head = s.stage === 'changes' ? `⏳ What's the status of the changes on ${name}? They came in ${niceIst(since)}.` : `⏳ What's the status of ${name}? You started it ${niceIst(since)}.`;
    return { type: 'ask', key, items, text: `${head}${liveSay}\nReply with when you'll send ${what}, e.g. *6pm* or *tomorrow 2pm*.${items.length ? ' Tap each number below as you finish that change.' : ''}\n-# PM ask · ${key}` };
  }
  const open = openItems(st.checklist, itemCount(st.checklist));
  const openText = open.length ? ` Still open: ${open.join(', ')}.` : '';
  if (st.eta) {
    if (now < st.eta + 30 * 6e4) return null;
    const n = Math.floor(workMs(st.eta, now) / AGAIN_AFTER);
    return { type: 'late', key, day: n, text: `⏰ ${name}: you said ${niceIst(st.eta)}. What's the status?${openText}${liveSay} Reply with a new time, or type *done* once it's sent.` };
  }
  const n = Math.floor(workMs(Date.parse(st.ask.timestamp || 0) || now, now) / AGAIN_AFTER);
  if (n < 1) return null;
  return { type: 'noeta', key, day: n, text: `⏳ ${name}: still no word on this one. What's the status?${openText}${liveSay} Reply with when you'll send ${what}, e.g. *tonight 6pm*.` };
}

export const CHECKLIST_HOLD = 'Not sent: checklist';
// Before a revised cut goes to the brand: the checklist numbers still untapped in the video thread (empty = fine)
export async function openChecklistFor(page) {
  try {
    const thread = threadOf(page);
    if (!thread) return [];
    const { discordApi } = await import('./editorthreads.js');
    const msgs = await discordApi('GET', `/channels/${thread}/messages?limit=100`);
    const round = Number(plain(page.properties?.Revisions) || 0) || 1;
    // this round's checklist under either key: the new one (Dec 14) or the first day's
    for (const key of [`wchanges r${round}`, `changes r${round}`]) {
      const st = threadState(msgs, key);
      if (st.checklist) return openItems(st.checklist, itemCount(st.checklist));
    }
    return [];
  } catch { return []; }
}

// A sponsored video: its title names a brand deal of that creator, or reads "Brand × Creator"
export function isSponsored(row, deals = [], pick = () => null) {
  if (row.type) return /sponsor/i.test(row.type); // the row's own TYPE (SPONSOR / PERSONAL) wins
  if (/×/.test(String(row.title || ''))) return true;
  return !!pick({ title: row.title, creator: row.creator || '', videoId: row.videoId }, deals);
}

const threadOf = (p) => ['Editor Thread ID', 'Video Thread ID', 'Discord Thread ID'].map((n) => plain(p.properties?.[n])).find((x) => /^\d{15,}$/.test(x || '')) || '';
const dateOf = (p, n) => p.properties?.[n]?.date?.start || null;

// One run (the heartbeat): returns lines saying what was sent, or with { dry } what would be sent
export async function editorLoop({ dry = !EDITOR_LOOP_LIVE } = {}) {
  if (!process.env.DISCORD_BOT_TOKEN) return [];
  const statuses = ['Assigned', 'Claude running', 'Manual editing', 'Changes']; // started work, changes waiting, and fresh handovers not yet started (Dec 19)
  const r = await notion('POST', `/data_sources/${DS.tracker}/query`, { page_size: 100, filter: { or: statuses.map((x) => ({ property: 'Status', select: { equals: x } })) } });
  const { discordApi, editorMention } = await import('./editorthreads.js');
  const { claimOnce } = await import('./briefs.js');
  const me = await discordApi('GET', '/users/@me').catch(() => null);
  // Which videos are sponsored: matched to a brand deal the way cuts are sent to brands, or a "Brand × Creator" title
  const { openDeals } = await import('./briefs.js');
  const { pickDealForRow } = await import('./brandsend.js');
  const deals = await openDeals({ withClosed: true }).catch(() => []);
  const now = Date.now();
  const out = [];
  const stalls = [];
  for (const p of r.results || []) {
    if (p.in_trash) continue;
    const row = {
      id: p.id, title: plain(p.properties?.['Video Title']) || 'Untitled video', status: plain(p.properties?.Status), editor: plain(p.properties?.Editor), creator: plain(p.properties?.Creator),
      created: p.created_time, edited: p.last_edited_time, assignedAt: dateOf(p, 'Assigned Date'), startedAt: dateOf(p, 'Started At'),
      changesAt: dateOf(p, 'Changes Requested At'), brandChangesAt: dateOf(p, 'Brand Changes At'), approvedAt: dateOf(p, 'Approved At'),
      revisions: Number(plain(p.properties?.Revisions)) || 0, videoId: plain(p.properties?.['Video ID']), type: plain(p.properties?.TYPE) || '',
    };
    row.sponsored = isSponsored(row, deals, pickDealForRow);
    const s = stageOf(row);
    const thread = threadOf(p);
    if (!s || !thread || quietRow(row, s)) continue;
    try {
      row.goLive = dateOf(p, 'Due By');
      if (row.videoId) { try { const v = await notion('GET', `/pages/${String(row.videoId).replace(/-/g, '')}`); row.goLive = v.properties?.['POST DATE']?.date?.start || v.properties?.['Post Date']?.date?.start || row.goLive; } catch { /* card not shared */ } }
      const at = await editorMention(row.editor, thread).catch(() => '');
      const msgs = await discordApi('GET', `/channels/${thread}/messages?limit=100`);
      const st = threadState(msgs, stageKey(s, sinceOf(row, s)), { botId: me?.id, editorId: at.replace(/\D/g, '') });
      const items = s.stage === 'changes' ? checklistItems((p.properties?.['Brand Feedback']?.rich_text || []).map((t) => t.plain_text).join('')) : [];
      if (startEscalation({ row, st, now }) && !dry && await claimOnce(`Editor loop · ${row.id} · start escalate`, 24 * 7).catch(() => false)) {
        stalls.push({ row: { ...row }, askAt: st.ask.timestamp });
        out.push(`${row.title}: not started, told Harsh`);
      }
      const d = decide({ row, s, st, now, items });
      if (!d) continue;
      const claim = `Editor loop · ${row.id} · ${d.key} · ${d.type}${d.day ? ' d' + d.day : ''}${d.slot ? ' s' + d.slot : ''}${d.at ? ' ' + d.at : ''}`;
      const line = `${row.title} (${row.editor || 'no editor'}, ${d.key}): ${d.type}`;
      if (dry) { out.push(`${line} → ${d.text.replace(/\n-# .*$/s, '').replace(/\n/g, ' ')}${d.items?.length ? ` [checklist: ${d.items.length} items]` : ''}`); continue; }
      if (!(await claimOnce(claim, 24 * 30).catch(() => false))) continue;
      const tag = at && d.type !== 'eta' ? `${at} ` : '';
      await discordApi('POST', `/channels/${thread}/messages`, { content: (tag + d.text).slice(0, 1990), allowed_mentions: { users: tag ? [at.replace(/\D/g, '')] : [] } });
      if (d.type === 'ask' && d.items.length) {
        const list = await discordApi('POST', `/channels/${thread}/messages`, { content: (`📋 **Checklist · round ${s.round || 1}**\n${d.items.map((x, i) => `${KEYCAPS[i]} ${x}`).join('\n')}\n-# PM checklist · ${d.key}`).slice(0, 1990), allowed_mentions: { parse: [] } });
        for (const k of KEYCAPS.slice(0, d.items.length)) { await discordApi('PUT', `/channels/${thread}/messages/${list.id}/reactions/${encodeURIComponent(k)}/@me`).catch(() => {}); await new Promise((x) => setTimeout(x, 350)); }
      }
      out.push(line);
    } catch (e) { console.error('editor loop', row.title, e.message); }
  }
  // One message per editor for every video they haven't started (see stallDigest)
  if (stalls.length) {
    const { discord, card } = await import('./briefs.js');
    for (const m of stallDigest(stalls, now)) await discord(`⚠️ ` + card(m.title, m.lines), 'pm').catch(() => {});
  }
  // Revised cuts held because checklist items were open: once every number is tapped, they go to the brand
  const held = await notion('POST', `/data_sources/${DS.tracker}/query`, { page_size: 20, filter: { and: [{ property: 'Status', select: { equals: 'In Review' } }, { property: 'Brand Send Note', rich_text: { starts_with: CHECKLIST_HOLD } }] } }).catch(() => ({ results: [] }));
  for (const p of held.results || []) {
    if ((await openChecklistFor(p)).length) continue;
    const title = plain(p.properties?.['Video Title']) || p.id;
    if (dry) { out.push(`${title}: checklist now complete → would go to the brand`); continue; }
    const { SEND_STATUS } = await import('./brandsend.js');
    await notion('PATCH', `/pages/${p.id}`, { properties: { Status: { select: { name: SEND_STATUS } }, 'Brand Send Note': { rich_text: [{ type: 'text', text: { content: 'Checklist complete, sending the revised cut to the brand.' } }] } } }).catch(() => {});
    const thread = threadOf(p);
    if (thread) await discordApi('POST', `/channels/${thread}/messages`, { content: `📤 Every change is ticked, so the revised cut of **${title}** is going to the brand now.`, allowed_mentions: { parse: [] } }).catch(() => {});
    out.push(`${title}: checklist complete, sent to the brand`);
  }
  return out;
}

// System check, Dec 22 afternoon: Prabal's seven untouched TRIALS videos reached Harsh as seven near-identical
// "hasn't started it" pings in one minute (WhatsApp mirrors the pm channel; rule 11, one message per thing). Videos
// one editor hasn't started go in ONE message, soonest go-live first. Pure.
export function stallDigest(stalls = [], now = Date.now()) {
  const by = new Map();
  for (const x of stalls) { const k = x.row?.editor || 'the editor'; if (!by.has(k)) by.set(k, []); by.get(k).push(x); }
  return [...by.entries()].map(([editor, xs]) => {
    xs.sort((a, b) => String(a.row?.goLive || '9999').localeCompare(String(b.row?.goLive || '9999')));
    if (xs.length === 1) {
      const { row, askAt } = xs[0];
      return { title: `${row.title} (${row.creator || '?'}) ${goLiveText(row, now)} and ${editor} hasn't started it`, lines: [`Assigned ${niceIst(Date.parse(row.assignedAt || row.created))}, asked in the video thread ${niceIst(Date.parse(askAt))}, no start and no reply`, 'Hand it to another editor, or move the post date'] };
    }
    return { title: `${editor} hasn't started ${xs.length} videos`, lines: [...xs.map(({ row }) => `${row.title} (${row.creator || '?'}) ${goLiveText(row, now)}`), 'Asked in each video thread, no start and no reply. Hand them to another editor, or move the post dates'] };
  });
}
