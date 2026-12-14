import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEta, checklistItems, threadState, openItems, decide, stageKey, niceIst, isSponsored } from '../lib/editorloop.js';

const IST = 5.5 * 36e5;
const ist = (s) => Date.parse(s + 'Z') - IST; // "2026-12-14T15:00" read as IST
const NOW = ist('2026-12-14T15:00'); // Mon 14 Dec, 3 PM IST

test('reads the times editors actually write', () => {
  assert.equal(parseEta('on it, 6pm', NOW), ist('2026-12-14T18:00'));
  assert.equal(parseEta('by 6', NOW), ist('2026-12-14T18:00'));
  assert.equal(parseEta('will share by 18:30', NOW), ist('2026-12-14T18:30'));
  assert.equal(parseEta('tomorrow 2pm', NOW), ist('2026-12-15T14:00'));
  assert.equal(parseEta('kal tak', NOW), ist('2026-12-15T21:00'));
  assert.equal(parseEta('tonight', NOW), ist('2026-12-14T22:00'));
  assert.equal(parseEta('eod', NOW), ist('2026-12-14T21:00'));
  assert.equal(parseEta('in 3 hours', NOW), NOW + 3 * 36e5);
  assert.equal(parseEta('wed 11am', NOW), ist('2026-12-16T11:00'));
  assert.equal(parseEta('16 dec 4pm', NOW), ist('2026-12-16T16:00'));
  assert.equal(parseEta('11am', NOW), ist('2026-12-15T11:00')); // already past today: tomorrow
});

test('words without a time are not a time', () => {
  for (const t of ['ok', 'done', 'on it', 'sure bro', 'what is the url at 44s?', 'checking the doc']) assert.equal(parseEta(t, NOW), null, t);
});

test('the Fotor notes become a checklist', () => {
  const fb = '• Opening (first 7s): replace the two clips with stronger motion graphics\n• The middle clip at 42s: replace\n• The URL shown at 44s is wrong: use https://www.fotor.com/agent/\n• The three clips at 46-49s\n• Also check the earlier points in the same doc';
  const items = checklistItems(fb);
  assert.equal(items.length, 5);
  assert.match(items[2], /^The URL shown at 44s/);
  assert.deepEqual(checklistItems('Make the logo bigger.'), ['Make the logo bigger.']);
  assert.equal(checklistItems(Array.from({ length: 14 }, (_, i) => `- note ${i}`).join('\n')).length, 10);
});

const bot = { id: '1', bot: true };
const ed = { id: '2' };
const msg = (id, author, content, ts = '2026-12-14T09:30:00Z', reactions) => ({ id: String(id), author, content, timestamp: ts, reactions });
// Harsh, Dec 14: only a video the editor started (Start the Edit) or one with changes waiting; first "what's the status?"
// 4 working hours in, then at most once a working day; only Mon-Sat 9 am - 7 pm IST
const edit = { title: '7 REPOS FOR MOTION DESIGN', creator: 'Valerie', status: 'Manual editing', startedAt: new Date(ist('2026-12-14T10:00')).toISOString(), goLive: '2026-12-16' };
const sEdit = { stage: 'edit' };
const keyE = stageKey(sEdit, ist('2026-12-14T10:00'));
const none = threadState([], keyE);

test('nothing before 4 working hours, then one "what\'s the status?"', () => {
  assert.equal(decide({ row: edit, s: sEdit, st: none, now: ist('2026-12-14T13:30') }), null);
  const d = decide({ row: edit, s: sEdit, st: none, now: ist('2026-12-14T14:05') });
  assert.equal(d.type, 'ask');
  assert.match(d.text, /What's the status of \*\*7 REPOS FOR MOTION DESIGN\*\* \(Valerie\)\? You started it Mon 14 Dec 10:00 am IST\. It goes live Wed 16 Dec/);
});

test('only started videos: not Assigned, not Editor review (already done)', () => {
  assert.equal(decide({ row: { ...edit, status: 'Editor review' }, s: sEdit, st: none, now: NOW }), null);
  assert.equal(decide({ row: { ...edit, startedAt: null }, s: sEdit, st: none, now: NOW }), null);
  assert.equal(decide({ row: edit, s: { stage: 'start' }, st: none, now: NOW }), null);
  assert.equal(decide({ row: { ...edit, startedAt: new Date(ist('2026-12-01T10:00')).toISOString() }, s: sEdit, st: none, now: NOW }), null);
});

test('working hours only: 4 hours counted Mon-Sat 9-7 IST, and nothing sent outside them', () => {
  const late = { ...edit, startedAt: new Date(ist('2026-12-14T17:00')).toISOString() };
  const k = threadState([], stageKey(sEdit, ist('2026-12-14T17:00')));
  assert.equal(decide({ row: late, s: sEdit, st: k, now: ist('2026-12-14T21:30') }), null); // after 7 pm
  assert.equal(decide({ row: late, s: sEdit, st: k, now: ist('2026-12-15T10:30') }), null); // 3.5 working hours
  assert.equal(decide({ row: late, s: sEdit, st: k, now: ist('2026-12-15T11:05') }).type, 'ask');
  const sat = { ...edit, startedAt: new Date(ist('2026-12-19T17:00')).toISOString() };
  const k2 = threadState([], stageKey(sEdit, ist('2026-12-19T17:00')));
  assert.equal(decide({ row: sat, s: sEdit, st: k2, now: ist('2026-12-20T12:00') }), null); // Sunday
  assert.equal(decide({ row: sat, s: sEdit, st: k2, now: ist('2026-12-21T11:05') }).type, 'ask'); // Monday
});

test('a time is confirmed, silence until it, then one check; no reply: once a working day', () => {
  const asked = msg(10, bot, `x\n-# PM ask · ${keyE}`, new Date(ist('2026-12-14T14:05')).toISOString());
  const thread = [asked, msg(11, ed, 'on it, 6pm', new Date(ist('2026-12-14T14:20')).toISOString())];
  const e = decide({ row: edit, s: sEdit, st: threadState(thread, keyE, { botId: '1', editorId: '2' }), now: ist('2026-12-14T14:25') });
  assert.equal(e.type, 'eta'); assert.equal(e.at, ist('2026-12-14T18:00'));
  const after = [...thread, msg(12, bot, `ok\n-# PM eta · ${keyE} · ${e.at}`)];
  const stA = threadState(after, keyE, { botId: '1' });
  assert.equal(decide({ row: edit, s: sEdit, st: stA, now: ist('2026-12-14T18:20') }), null);
  const l = decide({ row: edit, s: sEdit, st: stA, now: ist('2026-12-14T18:45') });
  assert.equal(l.type, 'late'); assert.match(l.text, /you said Mon 14 Dec 6:00 pm IST\. What's the status\?/);
  const stN = threadState([asked], keyE, { botId: '1' });
  assert.equal(decide({ row: edit, s: sEdit, st: stN, now: ist('2026-12-14T18:30') }), null);
  assert.equal(decide({ row: edit, s: sEdit, st: stN, now: ist('2026-12-15T14:10') }).type, 'noeta');
});

test('changes: the checklist comes with the first status question', () => {
  const sC = { stage: 'changes', round: 4, since: ist('2026-12-14T09:30') };
  const d = decide({ row: { title: 'Fotor × Chris', creator: 'Chris', sponsored: true, goLive: '2026-12-15' }, s: sC, st: threadState([], stageKey(sC, sC.since)), now: NOW, items: ['a', 'b'] });
  assert.equal(d.type, 'ask');
  assert.match(d.text, /status of the changes on \*\*Fotor × Chris\*\*/);
  assert.match(d.text, /Tap each number below/);
  assert.doesNotMatch(d.text, /goes live|TOMORROW/); // sponsored: never a go-live date
});

test('open checklist numbers come from the reactions', () => {
  const list = msg(13, bot, '📋 **Checklist · round 4**\n1️⃣ a\n2️⃣ b\n3️⃣ c\n-# PM checklist · wchanges r4', undefined, [
    { emoji: { name: '1️⃣' }, count: 2, me: true }, { emoji: { name: '2️⃣' }, count: 1, me: true }, { emoji: { name: '3️⃣' }, count: 2, me: true },
  ]);
  const st = threadState([msg(10, bot, 'x\n-# PM ask · wchanges r4'), list], 'wchanges r4', { botId: '1' });
  assert.deepEqual(openItems(st.checklist, 3), [2]);
});

test('IST times read naturally', () => { assert.equal(niceIst(ist('2026-12-15T14:00')), 'Tue 15 Dec 2:00 pm IST'); });

test('sponsored: a Brand × Creator title or a matching brand deal', () => {
  assert.equal(isSponsored({ title: 'Fotor × Chris' }), true);
  assert.equal(isSponsored({ title: '7 REPOS FOR MOTION DESIGN', creator: 'Valerie' }), false);
  assert.equal(isSponsored({ title: 'UPFLUENCE DUNCAN 2', creator: 'Duncan' }, [{}], () => ({ id: 'd' })), true);
});
