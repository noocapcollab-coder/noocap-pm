// Client call follow-ups (Harsh, Dec 8): what the bi-weekly calls decide gets done before the next call.
// After each call a scheduled Claude task reads the Wispr Flow notes and fills the Client Meetings row (Summary,
// Decisions, Next Call) plus one Call To-dos row per action item, owned by Harsh (backend: builds, automations, edits,
// videos) or Pratham (strategy: content, hooks, topics, client-facing). The PM then posts to #client-calls on Discord:
//   recap      the day after the call: what was decided and who owns each item
//   midpoint   7 days after the call: each owner's open items, asking for a status
//   pre-call   the day before the next call: what's done (with results to show the client) and what's still open
// Each post goes once (stamped on the meeting row) and only from 10am IST.
import { notion, queryAll, plain } from './notion.js';
import { discord } from './briefs.js';

export const MEETINGS_DS = '42f508e9-9dda-81b1-a1b4-000b98c33762';
export const TODOS_DS = '42f508e9-9dda-81df-9e9b-000baa93ef01';
const POST_HOUR_IST = 10;
const DONE = new Set(['Done', 'Dropped']);

const ist = (ms) => new Date(ms + 5.5 * 36e5).toISOString();
const istDay = (ms) => ist(ms).slice(0, 10);
// A stored time (often UTC, "2026-12-04T18:59:00.000Z" is Dec 5 in Mumbai) as its IST day; a bare date stays as it is
export const dayOf = (v) => { const t = String(v || ''); return t.length > 10 ? istDay(Date.parse(t)) : t; };
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// Pure: which post is due for one meeting now, or null. m = { callDay, nextCall, recap, midpoint, precall, hasItems }
export function dueStage(m, now = Date.now(), { force = false } = {}) {
  if (!m.callDay || !m.hasItems) return null;
  const today = istDay(now);
  if (!force && Number(ist(now).slice(11, 13)) < POST_HOUR_IST) return null;
  const pre = addDays(m.nextCall || addDays(m.callDay, 14), -1);
  if (!m.precall && today >= pre) return 'precall';
  if (!m.recap && today >= addDays(m.callDay, 1)) return 'recap';
  if (m.recap && !m.midpoint && today >= addDays(m.callDay, 7) && today < pre) return 'midpoint';
  return null;
}

const byOwner = (todos) => ['Harsh', 'Pratham', ''].map((o) => [o, todos.filter((t) => (t.owner || '') === o)]).filter(([, l]) => l.length);
const ownerName = (o) => o || 'Client';
const ICON = { Harsh: '🛠️', Pratham: '🧠', '': '🤝' };
const DOT = { Open: '🔴', 'In progress': '🟡', Done: '✅', Dropped: '⚪' };
const short = (d) => (d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'not set');
const cut = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
const task = (t) => String(t.task || '').replace(/^Client:\s*/i, '');
// One owner's items as a numbered list with a status dot, kept inside Discord's 1024-character field limit
function itemList(list, { status = false, note = false } = {}) {
  const rows = list.map((t, i) => `${status ? (DOT[t.status] || '🔴') + ' ' : ''}\`${i + 1}\` ${task(t)}${note && (t.result || t.update) ? `\n  ↳ _${t.result || t.update}_` : ''}`);
  let out = '';
  for (const r of rows) { if ((out + r).length > 1000) { out += '\n…'; break; } out += (out ? '\n' : '') + r; }
  return out || '—';
}
// The small table at the top: open and done per owner
function countTable(todos) {
  const rows = byOwner(todos).map(([o, l]) => [ownerName(o), l.filter((t) => !DONE.has(t.status)).length, l.filter((t) => t.status === 'Done').length]);
  return '```\n' + ['Owner      Open  Done', ...rows.map(([o, a, b]) => `${o.padEnd(10)} ${String(a).padStart(4)}  ${String(b).padStart(4)}`)].join('\n') + '\n```';
}
const bullets = (text) => String(text || '').split(/(?<=\.)\s+(?=[A-Z])|\n+/).map((x) => x.trim().replace(/^[•\-]\s*/, '')).filter(Boolean).map((x) => `• ${x}`).join('\n');

// Pure: the Discord post for one stage: { embed, text } (text is the plain fallback for #pm-alerts), or null
export function message(stage, m, todos) {
  const client = m.client || 'Client';
  const dates = `**Call:** ${short(m.callDay)}  ·  **Next call:** ${short(m.nextCall)}`;
  const open = todos.filter((t) => !DONE.has(t.status));
  let title, color, description, fields = [], footer;
  if (stage === 'recap') {
    title = `📋 Call recap · ${client}`; color = 0x5865f2;
    description = cut(`${dates}\n\n**Decided**\n${bullets(m.decisions) || '—'}\n\n${countTable(todos)}`, 4000);
    fields = byOwner(todos).map(([o, l]) => ({ name: `${ICON[o]} ${ownerName(o)} · ${l.length} task${l.length > 1 ? 's' : ''}`, value: itemList(l) }));
    footer = 'Mark Status and write the Update on each item in Call To-dos';
  } else if (stage === 'midpoint') {
    if (!open.length) return null;
    title = `⏳ Halfway check-in · ${client}`; color = 0xfaa61a;
    description = `${dates}\n\nWhat's the update on these? ${countTable(todos)}`;
    fields = byOwner(open).map(([o, l]) => ({ name: `${ICON[o]} ${ownerName(o)} · ${l.length} open`, value: itemList(l, { status: true, note: true }) }));
    footer = 'Write the update or result on each item in Call To-dos';
  } else {
    const done = todos.filter((t) => t.status === 'Done');
    title = `📞 ${client} call tomorrow`; color = 0x3ba55d;
    description = `${dates}\n\n${countTable(todos)}`;
    if (done.length) fields.push({ name: `✅ Done · bring these results (${done.length})`, value: itemList(done.map((t) => ({ ...t, update: t.result || t.update || 'no result written yet' })), { note: true }) });
    for (const [o, l] of byOwner(open)) fields.push({ name: `${ICON[o]} Still open · ${ownerName(o)} (${l.length})`, value: itemList(l, { status: true, note: true }) });
    footer = 'Results go in the Result column of Call To-dos';
  }
  const embed = { title: cut(title, 250), url: m.url, color, description, fields: fields.slice(0, 25), footer: { text: footer } };
  const text = [`**${title}**`, description, ...fields.map((f) => `**${f.name}**\n${f.value}`), m.url].join('\n\n');
  return { embed, text };
}

async function post(msg) {
  // #client-calls once its webhook is set in Vercel (DISCORD_CLIENT_CALLS_WEBHOOK), #pm-alerts until then
  const hook = process.env.DISCORD_CLIENT_CALLS_WEBHOOK;
  if (!hook) return discord(msg.text, 'pm', { now: true });
  const res = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ embeds: [msg.embed] }) });
  return res.ok;
}

const STAMP = { recap: 'Recap Posted', midpoint: 'Midpoint Posted', precall: 'Pre-call Posted' };

export async function runClientCalls(now = Date.now(), { force = false } = {}) {
  const since = addDays(istDay(now), -30);
  const meetings = await queryAll(MEETINGS_DS, { property: 'Date & Time', date: { on_or_after: since } }, { useCache: false });
  if (!meetings.length) return [];
  const all = await queryAll(TODOS_DS, undefined, { useCache: false });
  const sent = [];
  for (const p of meetings) {
    const g = (n) => plain(p.properties?.[n]);
    const todoIds = new Set((p.properties?.['Call To-dos']?.relation || []).map((r) => r.id));
    const todos = all.filter((t) => todoIds.has(t.id)).map((t) => ({
      task: plain(t.properties?.Task) || '', owner: plain(t.properties?.Owner) || '', status: plain(t.properties?.Status) || 'Open',
      update: plain(t.properties?.Update) || '', result: plain(t.properties?.Result) || '',
    }));
    const m = {
      url: p.url, client: g('Client'), decisions: g('Decisions') || '',
      callDay: dayOf(g('Date & Time')), nextCall: dayOf(g('Next Call')),
      recap: g('Recap Posted'), midpoint: g('Midpoint Posted'), precall: g('Pre-call Posted'), hasItems: todos.length > 0,
    };
    const stage = dueStage(m, now, { force });
    if (!stage) continue;
    const msg = message(stage, m, todos);
    if (msg && !(await post(msg))) continue; // Discord refused: try again next run
    await notion('PATCH', `/pages/${p.id}`, { properties: { [STAMP[stage]]: { date: { start: istDay(now) } } } });
    sent.push(`${m.client} ${stage}`);
  }
  return sent;
}
