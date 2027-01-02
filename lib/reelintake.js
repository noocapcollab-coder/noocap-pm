// Reel intake (Harsh, Dec 16). Pratham picks reference reels on Instagram for a creator and used to make each card by
// hand: a new card on the creator's board, the reel link in Ref Video, a title, then the transcript. Now he shares the
// reel to @harshhh__ai with the creator's name; the DM app (noocap-dm, src/intake.ts) transcribes it and an n8n
// workflow ("Reel intake") calls the hook action `reel-intake` here. The card lands at "3- Transcript", where the daily
// script routines pick it up.
import { notion } from './notion.js';
import { schemaOf } from './actions.js';
import { buildValue } from './actions.js';
import { claude, HAIKU } from './claude.js';

export const BOARDS = {
  lindsay: '301508e9-9dda-811b-83c7-000b46be09b1',
  chris: '2a1508e9-9dda-8125-bd63-000bb75578dd',
  duncan: '328508e9-9dda-8186-b4ca-000bd212e84b',
  valeri: 'f0dbec00-505d-4e16-8e51-b2fcfea21445',
  david: '898508e9-9dda-8383-ad90-070f01618f5a',
  suleiman: '425508e9-9dda-8152-bacd-000bcd694d0d',
  milo: 'af9dcf07-9aef-4ee1-b627-bbc904dfe227',
  brad: '28b508e9-9dda-81ba-8d7f-000b84b83fbd',
  harsh: '340508e9-9dda-80ae-9625-000b82f42207',
  emtech: '328508e9-9dda-8000-b3c9-000b0d791507',
};
const ALIAS = { valerie: 'valeri', valery: 'valeri', suliman: 'suleiman', sulaiman: 'suleiman', sully: 'suleiman', 'david iya': 'david', 'ai learns': 'milo' };
export const boardOf = (creator) => {
  const k = String(creator || '').trim().toLowerCase();
  return BOARDS[ALIAS[k] || k] || null;
};

// The card title in the style Pratham uses ("5 FREE GITHUB REPO", "KIMI K3 RUNS 300 AI AGENTS FOR FREE"). Pure.
export function cleanTitle(t) {
  return String(t || '').replace(/["“”*#]/g, '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 90);
}

export async function titleFor({ transcript, caption }) {
  const text = [caption && `Caption: ${caption}`, transcript && `Transcript: ${transcript}`].filter(Boolean).join('\n\n').slice(0, 6000);
  if (!text) return '';
  try {
    const out = await claude({
      _job: 'reel-title',
      model: HAIKU,
      max_tokens: 60,
      system: 'You name reference reels for a short-form video team. Reply with only the title: 3 to 8 words in capitals that say what the reel is about, the way a content strategist would label it (examples: "5 FREE GITHUB REPO", "KIMI K3 RUNS 300 AI AGENTS FOR FREE", "COPY ANYONES EDITING STYLE"). Use numerals for numbers and only facts that are in the reel.',
      messages: [{ role: 'user', content: text }],
    });
    return cleanTitle((out.content || []).map((c) => c.text || '').join(' '));
  } catch (e) {
    console.error('reel title', e.message);
    return '';
  }
}

const para = (s) => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', text: { content: s } }] } });
// The transcript as page blocks: Notion caps one text run at 2000 characters. Pure.
export function transcriptBlocks({ link, caption, transcript, kind = 'reel', note }) {
  const blocks = [];
  if (note) blocks.push(para(String(note).slice(0, 1900)));
  if (link) blocks.push({ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', text: { content: kind === 'carousel' ? 'Reference carousel: ' : 'Reference reel: ' } }, { type: 'text', text: { content: link, link: { url: link } } }] } });
  if (caption) blocks.push(para(`Caption: ${String(caption).slice(0, 1900)}`));
  if (kind === 'carousel') return blocks; // a carousel has nothing to transcribe
  blocks.push({ object: 'block', type: 'heading_2', heading_2: { rich_text: [{ type: 'text', text: { content: 'TRANSCRIPT' } }] } });
  const t = String(transcript || '').trim();
  if (!t) blocks.push(para('(No transcript: the reel could not be read. Transcribe it by hand.)'));
  for (let i = 0; i < t.length; i += 1900) blocks.push(para(t.slice(i, i + 1900)));
  return blocks.slice(0, 95);
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
let claimWait = 2500;
export const _setClaimWait = (ms) => { claimWait = ms; };
const refText = (p) => (p?.type === 'url' ? p.url || '' : (p?.rich_text || []).map((t) => t.plain_text ?? t.text?.content ?? '').join(''));
const findProp = (schema, test) => Object.entries(schema).find(([n, p]) => test(n.trim(), p));

export async function reelIntake({ creator, link, caption, transcript, from, kind: knownKind, note } = {}) {
  const ds = boardOf(creator);
  if (!ds) return { ok: false, error: `No board for "${creator}"` };
  const schema = await schemaOf(ds);
  // "Ref Video" (url) on most boards, "REF" (text) on Lindsay's
  const refProp = findProp(schema, (n, p) => /^ref(erence)?( ?video)?$/i.test(n) && ['url', 'rich_text'].includes(p.type));
  const refValue = (l) => (refProp[1].type === 'url' ? { url: l } : { rich_text: [{ type: 'text', text: { content: l, link: { url: l } } }] });
  // Same reel already on the board: say so instead of making a second card
  if (link && refProp) {
    // Matched on the post's code, not the whole link: the same reel comes as /reel/X/ one time and /p/X/ the next
    // (Harsh, Dec 17: "7 Claude skills" landed twice, once as a reel and once as a carousel)
    const code = shortcodeOf(link) || link.replace(/\/$/, '');
    const r = await notion('POST', `/data_sources/${ds}/query`, { page_size: 10, filter: { property: refProp[0], [refProp[1].type === 'url' ? 'url' : 'rich_text']: { contains: code } } }).catch(() => ({ results: [] }));
    // An archived card doesn't count: it was taken off this board (Jan 2, topics filed for the wrong creator)
    const hit = (r.results || []).find((p) => !p.in_trash && !isArchived(p));
    if (hit) {
      const tp = Object.values(hit.properties || {}).find((p) => p.type === 'title');
      // Written in the last 15 minutes: another run of the same burst just added it and has said so itself
      const recent = Date.now() - Date.parse(hit.last_edited_time || 0) < 15 * 60e3;
      return { ok: true, duplicate: true, recent, title: (tp?.title || []).map((t) => t.plain_text).join(''), url: hit.url };
    }
  }
  const title = (await titleFor({ transcript, caption })) || cleanTitle(String(caption || '').split('\n')[0]) || 'REFERENCE REEL';
  // The downloader says what the post is; the link alone can't (reels are shared as /p/ links too)
  const kind = knownKind || kindOf(link);
  const guessed = !knownKind && kindOf(link) === 'carousel';
  if (shortcodeOf(link)) link = `https://www.instagram.com/${kind === 'carousel' ? 'p' : 'reel'}/${shortcodeOf(link)}/`;
  const props = {};
  const titleProp = findProp(schema, (n, p) => p.type === 'title');
  if (titleProp) props[titleProp[0]] = { title: [{ type: 'text', text: { content: title } }] };
  if (refProp && link) props[refProp[0]] = refValue(link);
  const status = findProp(schema, (n, p) => /^status$/i.test(n) && (p.type === 'select' || p.type === 'status'));
  // A carousel keeps its slot's status: the carousel routines decide when it's ready
  if (status && kind === 'reel') { try { props[status[0]] = buildValue(status[1], '3- Transcript'); } catch { /* board without that status */ } }
  // Chris's board also has a file column called "Type": only the select one is the video type
  const type = findProp(schema, (n, p) => n === 'TYPE' && /select/.test(p.type)) || findProp(schema, (n, p) => /^type$/i.test(n) && /select/.test(p.type));
  const blocks = transcriptBlocks({ link, caption, transcript, kind, note });

  // Harsh, Dec 16: the week's plan already has placeholder cards titled "NA" (PERSONAL for reels, CAROUSEL for
  // carousels), each on a post date. A reel fills the next open slot of its kind instead of becoming a new card.
  // Harsh, Dec 17: two runs at the same moment picked the same NA card and both wrote into it. The slot is taken by
  // writing the title and link first; after a pause it is read back, and if another reel's link is on it now, that
  // run had it first, so this one moves on to the next open slot. The transcript goes in only once the slot is ours.
  const lost = new Set();
  let slot = null;
  for (let tries = 0; tries < 4; tries++) {
    const s = await openSlot(ds, schema, titleProp, type, kind, lost).catch((e) => { console.error('reel slot', e.message); return null; });
    if (!s) break;
    await notion('PATCH', `/pages/${s.id}`, { properties: props });
    await sleep(claimWait);
    const back = await notion('GET', `/pages/${s.id}`).catch(() => null);
    const on = back && refProp ? refText(back.properties?.[refProp[0]]) : link;
    if (!back || !link || !refProp || shortcodeOf(on) === shortcodeOf(link) || on === link) { slot = s; break; }
    console.log(`reel intake: ${creator} slot ${s.date || '?'} was taken by another reel at the same moment, trying the next one`);
    lost.add(s.id);
  }
  if (slot) {
    await notion('PATCH', `/blocks/${slot.id}/children`, { children: blocks }).catch((e) => console.error('reel slot body', e.message));
    console.log(`reel intake: ${creator} "${title}" filled the NA ${kind} slot ${slot.date || '(no date)'} from ${from || '?'}`);
    await logAdd({ creator, title, kind, link, url: slot.url, from });
    return { ok: true, title, url: slot.url, slot: slot.date || 'undated', kind, guessed, transcript: !!String(transcript || '').trim() };
  }
  if (type) { try { props[type[0]] = buildValue(type[1], kind === 'carousel' ? 'CAROUSEL' : 'PERSONAL'); } catch { /* no such option */ } }
  // Harsh, Dec 17: with every NA slot filled, the reel goes on next week's plan: the first day from next Sunday that
  // has no card of its kind yet (the week after if next week is full)
  const day = await nextFreeDay(ds, schema, type, kind).catch((e) => { console.error('reel next day', e.message); return null; });
  if (day) props[day.prop] = { date: { start: day.date } };
  const page = await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: ds }, properties: props, children: blocks });
  console.log(`reel intake: ${creator} "${title}" (no NA ${kind} slot, new card for ${day?.date || 'no date'}) from ${from || '?'}`);
  await logAdd({ creator, title, kind, link, url: page.url, from });
  return { ok: true, title, url: page.url, kind, guessed, noSlot: true, newDay: day?.date || null, noType: !!type && !typeFilterFor(type, kind), transcript: !!String(transcript || '').trim() };
}

// Every video added is kept in AGENT LOG so "how many videos did we add today / for Lindsay" has an answer (Harsh,
// Dec 22; lib/reelstats.js reads it). Never blocks the add.
async function logAdd({ creator, title, kind, link, url, from }) {
  const clean = (v) => String(v || '').replace(/\|/g, '/').slice(0, 300);
  await notion('POST', '/pages', { parent: { data_source_id: '4215bfda-0191-4e77-a40b-4c2d8b6e0d70' }, properties: {
    Event: { title: [{ type: 'text', text: { content: `Reel added · ${creator} · ${title}`.slice(0, 120) } }] },
    Time: { date: { start: new Date().toISOString() } },
    Area: { select: { name: 'Reel intake' } },
    Outcome: { select: { name: 'Changed' } },
    Details: { rich_text: [{ type: 'text', text: { content: `creator=${clean(creator)}|title=${clean(title)}|kind=${clean(kind)}|link=${clean(link)}|card=${clean(url)}|from=${clean(from)}` } }] },
  } }).catch((e) => console.error('reel intake log', e.message));
}

const statusName = (p) => { const x = Object.entries(p.properties || {}).find(([n, v]) => /^status$/i.test(n) && /select|status/.test(v.type))?.[1]; return x?.[x.type]?.name || ''; };
const isArchived = (p) => /^archived?$/i.test(statusName(p));

// Caption and transcript back out of a card the intake made. Pure.
export function readCardBlocks(blocks) {
  const txt = (b) => (b[b.type]?.rich_text || []).map((t) => t.plain_text ?? t.text?.content ?? '').join('');
  const i = blocks.findIndex((b) => b.type === 'heading_2' && /^transcript$/i.test(txt(b).trim()));
  const cap = (i < 0 ? blocks : blocks.slice(0, i)).map(txt).find((t) => /^Caption: /.test(t));
  const tr = i < 0 ? '' : blocks.slice(i + 1).map(txt).join('').trim();
  return { caption: cap ? cap.slice(9) : null, transcript: /^\(No transcript/.test(tr) ? null : tr || null };
}

// Moves a topic filed on the wrong creator's board (Harsh, Jan 2). It is added to the right board first; only then is
// the wrong card emptied: a filled NA slot goes back to "NA" on its date, a card made new is archived off the calendar.
// A card somebody has started working on is left alone and said so. Nothing is ever deleted.
export async function moveReel({ from, to, link, by }) {
  const ds = boardOf(from), code = shortcodeOf(link);
  if (!ds || !boardOf(to)) return { ok: false, error: `No board for "${ds ? to : from}"` };
  if (!code) return { ok: false, error: 'not an Instagram post link' };
  const schema = await schemaOf(ds);
  const ref = findProp(schema, (n, p) => /^ref(erence)?( ?video)?$/i.test(n) && ['url', 'rich_text'].includes(p.type));
  const r = await notion('POST', `/data_sources/${ds}/query`, { page_size: 10, filter: { property: ref[0], [ref[1].type === 'url' ? 'url' : 'rich_text']: { contains: code } } });
  const card = (r.results || []).find((p) => !p.in_trash && !isArchived(p));
  if (!card) return { ok: false, error: `it isn't on ${from}'s board` };
  const kids = (await notion('GET', `/blocks/${card.id}/children?page_size=100`)).results || [];
  const { caption, transcript } = readCardBlocks(kids);
  const tp = findProp(schema, (n, p) => /^type$/i.test(n) && /select/.test(p.type));
  const tv = tp && card.properties?.[tp[0]];
  const kind = JSON.stringify(tv?.select || tv?.multi_select || '').includes('CAROUSEL') ? 'carousel' : 'reel';
  const made = await reelIntake({ creator: to, link, caption, transcript, from: by, kind });
  if (!made.ok) return made;
  if (!/^(1|3)-/.test(statusName(card)) || Object.entries(card.properties || {}).some(([n, v]) => /^editor$/i.test(n) && v.select)) return { ...made, left: `${from}'s card is already being worked on, so I left it there` };
  const logs = (await notion('POST', '/data_sources/4215bfda-0191-4e77-a40b-4c2d8b6e0d70/query', { page_size: 20, filter: { and: [{ property: 'Area', select: { equals: 'Reel intake' } }, { property: 'Details', rich_text: { contains: code } }] } }).catch(() => ({ results: [] }))).results || [];
  const det = (p) => (p.properties?.Details?.rich_text || []).map((t) => t.plain_text).join('');
  const log = logs.find((p) => det(p).toLowerCase().startsWith(`creator=${String(from).toLowerCase()}|`));
  // The logged card address still carries the title it had when it was filled: "NA-<id>" for a slot
  const wasSlot = /notion\.(?:com|so)\/(?:p\/)?(?:[^|]*\/)?NA-[0-9a-f]{32}/i.test(det(log || {}));
  const props = {};
  const put = (test, v) => { const f = findProp(schema, test); if (f) { try { props[f[0]] = typeof v === 'function' ? v(f[1]) : v; } catch { /* board without that option */ } } };
  if (wasSlot) {
    put((n, p) => p.type === 'title', { title: [{ type: 'text', text: { content: 'NA' } }] });
    put((n, p) => n.trim() === ref[0].trim(), (p) => (p.type === 'url' ? { url: null } : { rich_text: [] }));
    put((n, p) => /^status$/i.test(n), (p) => buildValue(p, '1- Idea Assigned'));
  } else {
    put((n, p) => /^status$/i.test(n), (p) => { try { return buildValue(p, 'Archived'); } catch { return buildValue(p, 'Archive'); } });
    put((n, p) => /^post ?date$/i.test(n) && p.type === 'date', { date: null });
  }
  await notion('PATCH', `/pages/${card.id}`, { properties: props });
  if (wasSlot) for (const b of kids) await notion('DELETE', `/blocks/${b.id}`).catch(() => {});
  // The day's count follows the move (lib/reelstats.js counts rows in this Area)
  if (log) await notion('PATCH', `/pages/${log.id}`, { properties: { Area: { select: null }, Event: { title: [{ type: 'text', text: { content: `Reel moved off ${from}'s board to ${to}'s · ${made.title}`.slice(0, 120) } }] } } }).catch(() => {});
  return { ...made, cleared: wasSlot ? 'slot' : 'archived' };
}

// An instagram.com/p/ link is a post (carousels are posts); /reel/ and /tv/ are reels. Pure.
export function kindOf(link) {
  return /instagram\.com\/(?:[A-Za-z0-9._]+\/)?p\//i.test(String(link || '')) ? 'carousel' : 'reel';
}

// A placeholder card: titled NA (or N/A, TBD). Pure.
export const isPlaceholder = (t) => /^\s*(n\/?a|tbd)\s*$/i.test(String(t || ''));

const todayIST = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);

// Of the slot cards, the one to fill: the earliest dated today or later, then undated ones. Slots dated in the past
// are left alone (that day has gone). Pure.
export function pickSlot(slots, today = todayIST()) {
  const ahead = slots.filter((x) => x.date && x.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  return ahead[0] || slots.find((x) => !x.date) || null;
}

// The Type filter for a reel or carousel, using only the options this board has: a filter naming a missing option is
// refused by Notion (Dec 17: David's and Suleiman's boards have no CAROUSEL, so even reels found no NA slot and no date).
// null when the board has no option for this kind at all. Pure.
export function typeFilterFor(type, kind) {
  if (!type) return null;
  const opts = new Set(((type[1][type[1].type] || {}).options || type[1].options || []).map((o) => o.name));
  const want = kind === 'carousel' ? 'CAROUSEL' : 'PERSONAL';
  if (opts.size && !opts.has(want)) return null;
  if (type[1].type !== 'multi_select') return [{ property: type[0], select: { equals: want } }];
  const not = kind === 'reel' ? ['CAROUSEL', 'REPOST'].filter((o) => !opts.size || opts.has(o)) : [];
  return [{ property: type[0], multi_select: { contains: want } }, ...not.map((o) => ({ property: type[0], multi_select: { does_not_contain: o } }))];
}

async function openSlot(ds, schema, titleProp, type, kind, skip = new Set()) {
  const typeFilter = typeFilterFor(type, kind);
  if (!titleProp || !typeFilter) return null;
  const names = ['NA', 'Na', 'na', 'N/A', 'n/a', 'TBD'];
  const r = await notion('POST', `/data_sources/${ds}/query`, {
    page_size: 100,
    filter: { and: [...typeFilter, { or: names.map((n) => ({ property: titleProp[0], title: { equals: n } })) }] },
  });
  const dateProp = findProp(schema, (n, p) => /^post ?date$/i.test(n) && p.type === 'date');
  const slots = (r.results || []).filter((pg) => !pg.in_trash && !skip.has(pg.id) && isPlaceholder((pg.properties?.[titleProp[0]]?.title || []).map((t) => t.plain_text).join('')))
    .map((pg) => ({ id: pg.id, url: pg.url, date: dateProp ? (pg.properties?.[dateProp[0]]?.date?.start || '').slice(0, 10) || null : null }));
  return pickSlot(slots);
}

// The day a new card goes on when the week's NA slots are all used: from next Sunday (the boards' calendars start on
// Sunday), the first day with no card of this kind; a full week moves on to the next, up to 4 weeks out; all full, the
// least busy day of next week. `taken` maps YYYY-MM-DD to the number of cards of this kind that day. Pure.
export function freeDay(taken = {}, today = todayIST()) {
  const t = new Date(`${today}T00:00:00Z`);
  const sunday = new Date(t.getTime() + (7 - t.getUTCDay()) * 864e5);
  const day = (n) => new Date(sunday.getTime() + n * 864e5).toISOString().slice(0, 10);
  // Harsh, Dec 18: never a Sunday ("make sure not to add the topics on sunday"); the week's days are Monday to Saturday
  const ok = (n) => n % 7 !== 0;
  for (let n = 0; n < 28; n++) if (ok(n) && !taken[day(n)]) return day(n);
  let best = day(1);
  for (let n = 2; n < 7; n++) if ((taken[day(n)] || 0) < (taken[best] || 0)) best = day(n);
  return best;
}

async function nextFreeDay(ds, schema, type, kind) {
  const dateProp = findProp(schema, (n, p) => /^post ?date$/i.test(n) && p.type === 'date');
  if (!dateProp) return null;
  // A board with no option for this kind still gets a date: the least busy day, counting every card
  const typeFilter = typeFilterFor(type, kind) || [];
  const from = todayIST();
  const r = await notion('POST', `/data_sources/${ds}/query`, {
    page_size: 100,
    filter: { and: [...typeFilter, { property: dateProp[0], date: { after: from } }, { property: dateProp[0], date: { before: new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10) } }] },
  });
  const taken = {};
  for (const pg of r.results || []) { const d = (pg.properties?.[dateProp[0]]?.date?.start || '').slice(0, 10); if (d) taken[d] = (taken[d] || 0) + 1; }
  return { prop: dateProp[0], date: freeDay(taken, from) };
}

// The post's code in an instagram.com/reel|reels|p|tv/<code> link. Pure.
export function shortcodeOf(link) {
  const m = String(link || '').match(/instagram\.com\/(?:[A-Za-z0-9._]+\/)?(?:reels?|p|tv)\/([A-Za-z0-9_-]+)/i);
  return m ? m[1] : null;
}
