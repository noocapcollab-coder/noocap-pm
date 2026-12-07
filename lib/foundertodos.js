// Founder To-dos on Discord (Harsh, Dec 8): every open task owned by Harsh or Pratham is posted once in #client-calls, tagging the owner, with a ✅ under it. Clicking that ✅ marks the task Done in Notion (and the message says
// so); a task ticked in Notion is closed on Discord too. Every morning from 10am IST each founder with open tasks gets
// one reminder listing them, linked to their messages, until they're done.
// Uses the PM's Discord bot (DISCORD_BOT_TOKEN, DISCORD_GUILD_ID). The channel is DISCORD_FOUNDERS_CHANNEL_ID when set,
// otherwise the server channel whose name has "founder" in it; the bot must be able to see and post there.
import { notion, queryAll, plain } from './notion.js';
import { TODOS_DS } from './clientcalls.js';

const API = 'https://discord.com/api/v10';
const TICK = '✅';
const FOUNDERS = ['Harsh', 'Pratham'];
const REMIND_HOUR_IST = 10;
const rt = (s) => [{ type: 'text', text: { content: String(s || '').slice(0, 1900) } }];
const istNow = (ms) => new Date(ms + 5.5 * 36e5).toISOString();
const short = (d) => (d ? new Date(String(d).slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');

async function api(method, path, body) {
  const tok = String(process.env.DISCORD_BOT_TOKEN || '').trim();
  if (!tok) throw new Error('DISCORD_BOT_TOKEN is not set');
  const res = await fetch(API + path, { method, headers: { authorization: `Bot ${tok}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 204) return {};
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Discord ${res.status}: ${JSON.stringify(data).slice(0, 160)}`);
  return data;
}

let channelCache = null;
export async function foundersChannel() {
  if (process.env.DISCORD_FOUNDERS_CHANNEL_ID) return process.env.DISCORD_FOUNDERS_CHANNEL_ID;
  if (channelCache) return channelCache;
  // Harsh, Dec 8: the founder tasks go in #client-calls, next to the call recaps (its webhook says which channel it is)
  const hook = process.env.DISCORD_CLIENT_CALLS_WEBHOOK;
  if (hook) { const info = await fetch(hook).then((r) => (r.ok ? r.json() : null)).catch(() => null); if (info?.channel_id) return (channelCache = info.channel_id); }
  const chans = await api('GET', `/guilds/${process.env.DISCORD_GUILD_ID}/channels`);
  const c = (chans || []).find((x) => x.type === 0 && /client-calls|founder/i.test(x.name || ''));
  if (!c) throw new Error('No channel for founder tasks: #client-calls was not found');
  return (channelCache = c.id);
}

const idCache = {};
async function userId(name) {
  const envKey = `DISCORD_ID_${name.toUpperCase()}`;
  if (process.env[envKey]) return process.env[envKey];
  if (idCache[name]) return idCache[name];
  const found = await api('GET', `/guilds/${process.env.DISCORD_GUILD_ID}/members/search?query=${encodeURIComponent(name)}&limit=10`).catch(() => []);
  const re = new RegExp(`^${name}\\b`, 'i');
  const m = (found || []).find((x) => !x.user?.bot && [x.user?.global_name, x.user?.username, x.nick].some((n) => re.test(String(n || '').trim())));
  return (idCache[name] = m?.user?.id || null);
}
const mention = async (name) => { const id = await userId(name); return id ? `<@${id}>` : `**${name}**`; };

// Pure: the task post
export function taskText(t, who) {
  const bits = [t.client && `👤 ${t.client}`, t.due && `📅 due ${short(t.due)}`, t.area && `🏷️ ${t.area}`].filter(Boolean).join('  ·  ');
  return `📌 ${who}, you need to get this done:\n**${t.task}**${bits ? `\n${bits}` : ''}\n-# Click ${TICK} below when it's done`;
}
// Pure: the daily reminder for one founder
export function reminderText(who, items, link) {
  const rows = items.map((t, i) => `\`${i + 1}\` ${t.msg ? `[${t.task}](${link(t)})` : t.task}${t.due ? ` · due ${short(t.due)}` : ''}${t.overdue ? ' ⚠️ overdue' : ''}`);
  let out = `⏰ ${who}, ${items.length} task${items.length > 1 ? 's' : ''} still open:\n`;
  for (const r of rows) { if ((out + r).length > 1900) { out += '\n…'; break; } out += r + '\n'; }
  return out + `-# Open a task and click ${TICK} when it's done`;
}

function readTask(p) {
  const g = (n) => plain(p.properties?.[n]);
  return { id: p.id, task: g('Task') || '', owner: g('Owner') || '', status: g('Status') || 'Open', client: g('Client') || '', area: g('Area') || '',
    due: g('Due') || '', msg: g('Discord Message') || '', channel: g('Discord Channel') || '', reminded: g('Last Reminded') || '' };
}

export async function runFounderTodos(now = Date.now(), { forceRemind = false } = {}) {
  if (!process.env.DISCORD_BOT_TOKEN || !process.env.DISCORD_GUILD_ID) return { skipped: 'no Discord bot' };
  const rows = (await queryAll(TODOS_DS, { property: 'Owner', select: { is_not_empty: true } }, { useCache: false })).map(readTask).filter((t) => FOUNDERS.includes(t.owner));
  const out = { posted: [], ticked: [], closed: [], reminded: [] };
  let channel;
  try { channel = await foundersChannel(); } catch (e) { return { skipped: e.message }; }
  const link = (t) => `https://discord.com/channels/${process.env.DISCORD_GUILD_ID}/${(t.channel || channel).split(':')[0]}/${t.msg}`;
  const today = istNow(now).slice(0, 10);

  for (const t of rows) {
    const closed = ['Done', 'Dropped'].includes(t.status);
    // Ticked on Discord: someone (not the bot) clicked ✅
    if (!closed && t.msg) {
      const users = await api('GET', `/channels/${t.channel || channel}/messages/${t.msg}/reactions/${encodeURIComponent(TICK)}`).catch(() => []);
      const human = (users || []).find((u) => !u.bot);
      if (human) {
        await notion('PATCH', `/pages/${t.id}`, { properties: { Status: { status: { name: 'Done' } }, 'Done At': { date: { start: new Date(now).toISOString() } } } });
        await api('PATCH', `/channels/${t.channel || channel}/messages/${t.msg}`, { content: `~~${t.task}~~\n${TICK} Done by ${human.global_name || human.username} · ${short(today)}` }).catch(() => {});
        out.ticked.push(t.task); t.status = 'Done';
        continue;
      }
    }
    // Ticked in Notion: close the Discord message once (it no longer offers the ✅ prompt)
    if (closed && t.msg && !t.channel.endsWith(':closed')) {
      await api('PATCH', `/channels/${t.channel || channel}/messages/${t.msg}`, { content: `~~${t.task}~~\n${t.status === 'Done' ? TICK + ' Done' : '⚪ Dropped'} (marked in Notion)` }).catch(() => {});
      await notion('PATCH', `/pages/${t.id}`, { properties: { 'Discord Channel': { rich_text: rt(`${t.channel || channel}:closed`) } } });
      out.closed.push(t.task);
      continue;
    }
    // New open task: post it once with a ✅ to click
    if (!closed && !t.msg) {
      const m = await api('POST', `/channels/${channel}/messages`, { content: taskText(t, await mention(t.owner)), allowed_mentions: { parse: ['users'] } });
      await api('PUT', `/channels/${channel}/messages/${m.id}/reactions/${encodeURIComponent(TICK)}/@me`).catch(() => {});
      await notion('PATCH', `/pages/${t.id}`, { properties: { 'Discord Message': { rich_text: rt(m.id) }, 'Discord Channel': { rich_text: rt(channel) } } });
      t.msg = m.id; t.channel = channel; t.reminded = today;
      await notion('PATCH', `/pages/${t.id}`, { properties: { 'Last Reminded': { date: { start: today } } } }).catch(() => {});
      out.posted.push(`${t.owner}: ${t.task}`);
    }
  }

  // One reminder a day per founder from 10am IST, for tasks not posted or reminded today
  if (forceRemind || Number(istNow(now).slice(11, 13)) >= REMIND_HOUR_IST) {
    for (const who of FOUNDERS) {
      const open = rows.filter((t) => t.owner === who && !['Done', 'Dropped'].includes(t.status) && t.msg);
      if (!open.length || (!forceRemind && open.every((t) => t.reminded === today))) continue;
      const items = open.sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9'))).map((t) => ({ ...t, overdue: t.due && t.due.slice(0, 10) < today }));
      await api('POST', `/channels/${channel}/messages`, { content: reminderText(await mention(who), items, link), allowed_mentions: { parse: ['users'] }, flags: 4 });
      for (const t of open) await notion('PATCH', `/pages/${t.id}`, { properties: { 'Last Reminded': { date: { start: today } } } }).catch(() => {});
      out.reminded.push(`${who} (${open.length})`);
    }
  }
  return out;
}
