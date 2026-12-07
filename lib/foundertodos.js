// Founder To-dos on Discord (Harsh, Dec 8). Each founder has ONE checklist message in #client-calls: their open tasks,
// numbered 1️⃣ to 🔟 (a second message only past 10), with those number reactions under it. Clicking a number marks that
// task Done in Notion and strikes it through in the list. A task ticked in Notion is struck through too.
// The checklist is posted fresh (old one deleted, so the channel never fills up) when new tasks arrive and once a day
// from 10am IST as the reminder, until everything is done. Harsh: the one-message-per-task version was too cluttered.
// Uses the PM's Discord bot (DISCORD_BOT_TOKEN, DISCORD_GUILD_ID); the channel is #client-calls.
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

export const NUMS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
const CLOSED = ['Done', 'Dropped'];

// Pure: one checklist message. items: [{ task, client, due, status }] in slot order; done ones are struck through
export function checklistText(who, items, { today = '', part = '' } = {}) {
  const open = items.filter((t) => !CLOSED.includes(t.status)).length;
  const head = `📋 ${who} · **${open} open**${part}`;
  const rows = items.map((t, i) => {
    const meta = [t.client, t.due && `due ${short(t.due)}${today && String(t.due).slice(0, 10) < today && !CLOSED.includes(t.status) ? ' ⚠️' : ''}`].filter(Boolean).join(' · ');
    return CLOSED.includes(t.status) ? `${TICK} ~~${t.task}~~` : `${NUMS[i]} ${t.task}${meta ? `\n-# ${meta}` : ''}`;
  });
  return [head, ...rows, '-# Tap a number below when that task is done'].join('\n').slice(0, 1990);
}

// Pure: did a person (not the bot) add this emoji? Discord counts the bot's own reaction too
const bare = (e) => String(e || '').replace(/\uFE0F/g, '');
export function humanTapped(reactions, emoji) {
  const r = (reactions || []).find((x) => bare(x.emoji?.name) === bare(emoji));
  return !!r && Number(r.count || 0) - (r.me ? 1 : 0) > 0;
}

// "Discord Message" on a task: "<messageId>#<slot>"
const ref = (s) => { const m = String(s || '').match(/^(\d+)#(\d+)$/); return m ? { msg: m[1], slot: Number(m[2]) } : null; };

function readTask(p) {
  const g = (n) => plain(p.properties?.[n]);
  return { id: p.id, task: g('Task') || '', owner: g('Owner') || '', status: g('Status') || 'Open', client: g('Client') || '',
    due: g('Due') || '', disc: g('Discord Message') || '', channel: String(g('Discord Channel') || '').split(':')[0], reminded: g('Last Reminded') || '' };
}

export async function runFounderTodos(now = Date.now(), { forceRemind = false } = {}) {
  if (!process.env.DISCORD_BOT_TOKEN || !process.env.DISCORD_GUILD_ID) return { skipped: 'no Discord bot' };
  let channel;
  try { channel = await foundersChannel(); } catch (e) { return { skipped: e.message }; }
  const rows = (await queryAll(TODOS_DS, { property: 'Owner', select: { is_not_empty: true } }, { useCache: false })).map(readTask).filter((t) => FOUNDERS.includes(t.owner));
  const today = istNow(now).slice(0, 10);
  const afterTen = Number(istNow(now).slice(11, 13)) >= REMIND_HOUR_IST;
  const out = { ticked: [], posted: [] };
  const setProps = (t, props) => notion('PATCH', `/pages/${t.id}`, { properties: props }).catch(() => {});

  for (const who of FOUNDERS) {
    const mine = rows.filter((t) => t.owner === who);
    // 1. Ticks: a number clicked by a person (not the bot) on a live checklist marks that slot's task Done
    const byMsg = new Map();
    for (const t of mine) { const r = ref(t.disc); if (r) (byMsg.get(r.msg) || byMsg.set(r.msg, []).get(r.msg)).push({ ...t, slot: r.slot }); }
    for (const [msg, list] of byMsg) {
      let changed = false;
      // Read the message's reactions once: a number someone other than the bot tapped has a count above the bot's own
      // (Dec 8: asking each emoji's user list by name missed Harsh's tap, keycap emojis are stored without U+FE0F)
      const live = await api('GET', `/channels/${list[0].channel || channel}/messages/${msg}`).catch(() => null);
      const tapped = (slot) => humanTapped(live?.reactions, NUMS[slot]);
      for (const t of list) {
        if (CLOSED.includes(t.status)) continue;
        if (tapped(t.slot)) {
          await setProps(t, { Status: { status: { name: 'Done' } }, 'Done At': { date: { start: new Date(now).toISOString() } } });
          const row = mine.find((x) => x.id === t.id); if (row) row.status = 'Done';
          t.status = 'Done'; changed = true; out.ticked.push(t.task);
        }
      }
      // Done here or in Notion: strike it through in the live list
      const shown = list.sort((a, b) => a.slot - b.slot).map((t) => ({ ...t, status: (mine.find((x) => x.id === t.id) || t).status }));
      if (changed || shown.some((t) => CLOSED.includes(t.status))) {
        await api('PATCH', `/channels/${shown[0].channel || channel}/messages/${msg}`, { content: checklistText(await mention(who), shown, { today }), allowed_mentions: { parse: [] } }).catch(() => {});
      }
    }
    // 2. Post a fresh checklist when a task has none yet (new or from the old one-per-task posts), or once a day from 10am
    const open = mine.filter((t) => !CLOSED.includes(t.status));
    const fresh = open.some((t) => !ref(t.disc));
    const daily = (afterTen || forceRemind) && open.length && open.some((t) => t.reminded !== today);
    if (!open.length || (!fresh && !daily && !forceRemind)) continue;
    // Remove the old messages (old checklists and old single-task posts) so the channel keeps one live list per founder
    const old = new Set(mine.map((t) => (ref(t.disc)?.msg || (/^\d+$/.test(t.disc) ? t.disc : ''))).filter(Boolean));
    for (const m of old) await api('DELETE', `/channels/${channel}/messages/${m}`).catch(() => {});
    const sorted = open.sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9')) || a.task.localeCompare(b.task));
    for (let i = 0; i < sorted.length; i += NUMS.length) {
      const chunk = sorted.slice(i, i + NUMS.length);
      const part = sorted.length > NUMS.length ? ` · part ${i / NUMS.length + 1}` : '';
      const m = await api('POST', `/channels/${channel}/messages`, { content: checklistText(await mention(who), chunk, { today, part }), allowed_mentions: { parse: ['users'] } });
      for (let k = 0; k < chunk.length; k++) {
        await api('PUT', `/channels/${channel}/messages/${m.id}/reactions/${encodeURIComponent(NUMS[k])}/@me`).catch(() => {});
        await setProps(chunk[k], { 'Discord Message': { rich_text: rt(`${m.id}#${k}`) }, 'Discord Channel': { rich_text: rt(channel) }, 'Last Reminded': { date: { start: today } } });
      }
    }
    out.posted.push(`${who} (${sorted.length})`);
  }
  // Notion-closed tasks that were never in a checklist need nothing
  return out;
}
