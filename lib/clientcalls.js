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

const line = (t) => `• ${t.task}${t.status !== 'Open' ? ` (${t.status.toLowerCase()})` : ''}${t.update ? ` — ${t.update}` : ''}`;
const byOwner = (todos) => ['Harsh', 'Pratham', ''].map((o) => [o, todos.filter((t) => (t.owner || '') === o)]).filter(([, l]) => l.length);
const label = (o) => (o ? `**${o}**` : '**Client side or no owner**');

// Pure: the Discord message for one stage
export function message(stage, m, todos) {
  const head = `${m.client || 'Client'} · ${m.callDay}${m.nextCall ? ` · next call ${m.nextCall}` : ''}`;
  if (stage === 'recap') {
    const parts = [`📋 **Call recap: ${head}**`];
    if (m.decisions) parts.push(`Decided:\n${m.decisions.slice(0, 700)}`);
    for (const [o, l] of byOwner(todos)) parts.push(`${label(o)}\n${l.map(line).join('\n')}`);
    parts.push(`Tick them off in Call To-dos as you go: ${m.url}`);
    return parts.join('\n\n');
  }
  const open = todos.filter((t) => !DONE.has(t.status));
  if (stage === 'midpoint') {
    if (!open.length) return null;
    const parts = [`⏳ **Halfway to the next ${m.client} call**: what's the update on these?`];
    for (const [o, l] of byOwner(open)) parts.push(`${label(o)}\n${l.map(line).join('\n')}`);
    parts.push(`Write the update or result on each item: ${m.url}`);
    return parts.join('\n\n');
  }
  const done = todos.filter((t) => t.status === 'Done');
  const parts = [`📞 **${m.client} call tomorrow** (${m.nextCall || 'date not set'})`];
  if (done.length) parts.push(`Done, bring these results:\n${done.map((t) => `• ${t.task}${t.result ? ` — ${t.result}` : t.update ? ` — ${t.update}` : ' — no result written yet'}`).join('\n')}`);
  if (open.length) for (const [o, l] of byOwner(open)) parts.push(`Still open for ${label(o)}\n${l.map(line).join('\n')}`);
  parts.push(m.url);
  return parts.join('\n\n');
}

async function post(text) {
  // #client-calls once its webhook is set in Vercel (DISCORD_CLIENT_CALLS_WEBHOOK), #pm-alerts until then
  const hook = process.env.DISCORD_CLIENT_CALLS_WEBHOOK;
  if (!hook) return discord(text, 'pm', { now: true });
  const res = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: String(text).slice(0, 1990) }) });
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
    const text = message(stage, m, todos);
    if (text && !(await post(text))) continue; // Discord refused: try again next run
    await notion('PATCH', `/pages/${p.id}`, { properties: { [STAMP[stage]]: { date: { start: istDay(now) } } } });
    sent.push(`${m.client} ${stage}`);
  }
  return sent;
}
