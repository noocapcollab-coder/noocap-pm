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

async function titleFor({ transcript, caption }) {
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
export function transcriptBlocks({ link, caption, transcript }) {
  const blocks = [];
  if (link) blocks.push({ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', text: { content: 'Reference reel: ' } }, { type: 'text', text: { content: link, link: { url: link } } }] } });
  if (caption) blocks.push(para(`Caption: ${String(caption).slice(0, 1900)}`));
  blocks.push({ object: 'block', type: 'heading_2', heading_2: { rich_text: [{ type: 'text', text: { content: 'TRANSCRIPT' } }] } });
  const t = String(transcript || '').trim();
  if (!t) blocks.push(para('(No transcript: the reel could not be read. Transcribe it by hand.)'));
  for (let i = 0; i < t.length; i += 1900) blocks.push(para(t.slice(i, i + 1900)));
  return blocks.slice(0, 95);
}

const findProp = (schema, test) => Object.entries(schema).find(([n, p]) => test(n.trim(), p));

export async function reelIntake({ creator, link, caption, transcript, from } = {}) {
  const ds = boardOf(creator);
  if (!ds) return { ok: false, error: `No board for "${creator}"` };
  const schema = await schemaOf(ds);
  // "Ref Video" (url) on most boards, "REF" (text) on Lindsay's
  const refProp = findProp(schema, (n, p) => /^ref(erence)?( ?video)?$/i.test(n) && ['url', 'rich_text'].includes(p.type));
  const refValue = (l) => (refProp[1].type === 'url' ? { url: l } : { rich_text: [{ type: 'text', text: { content: l, link: { url: l } } }] });
  // Same reel already on the board: say so instead of making a second card
  if (link && refProp) {
    const r = await notion('POST', `/data_sources/${ds}/query`, { page_size: 1, filter: { property: refProp[0], [refProp[1].type === 'url' ? 'url' : 'rich_text']: refProp[1].type === 'url' ? { equals: link } : { contains: link.replace(/\/$/, '') } } }).catch(() => ({ results: [] }));
    const hit = (r.results || [])[0];
    if (hit) {
      const tp = Object.values(hit.properties || {}).find((p) => p.type === 'title');
      return { ok: true, duplicate: true, title: (tp?.title || []).map((t) => t.plain_text).join(''), url: hit.url };
    }
  }
  const title = (await titleFor({ transcript, caption })) || cleanTitle(String(caption || '').split('\n')[0]) || 'REFERENCE REEL';
  const props = {};
  const titleProp = findProp(schema, (n, p) => p.type === 'title');
  if (titleProp) props[titleProp[0]] = { title: [{ type: 'text', text: { content: title } }] };
  if (refProp && link) props[refProp[0]] = refValue(link);
  const status = findProp(schema, (n, p) => /^status$/i.test(n) && (p.type === 'select' || p.type === 'status'));
  if (status) { try { props[status[0]] = buildValue(status[1], '3- Transcript'); } catch { /* board without that status */ } }
  // Chris's board also has a file column called "Type": only the select one is the video type
  const type = findProp(schema, (n, p) => n === 'TYPE' && /select/.test(p.type)) || findProp(schema, (n, p) => /^type$/i.test(n) && /select/.test(p.type));
  if (type) { try { props[type[0]] = buildValue(type[1], 'PERSONAL'); } catch { /* no PERSONAL option */ } }
  const page = await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: ds }, properties: props, children: transcriptBlocks({ link, caption, transcript }) });
  console.log(`reel intake: ${creator} "${title}" from ${from || '?'}`);
  return { ok: true, title, url: page.url, transcript: !!String(transcript || '').trim() };
}
