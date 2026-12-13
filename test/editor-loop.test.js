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
const row = { title: 'Fotor × Chris', creator: 'Chris', goLive: '2026-12-22' };
const s = { stage: 'changes', round: 4, since: ist('2026-12-09T21:26') };

test('first run asks once for a time, with the checklist', () => {
  const st = threadState([], 'changes r4');
  const d = decide({ row, s, st, now: NOW, items: ['a', 'b'] });
  assert.equal(d.type, 'ask');
  assert.match(d.text, /Reply here with when you'll have it the revised cut is done/);
  assert.match(d.text, /-# PM ask · changes r4$/);
  assert.equal(stageKey(s), 'changes r4');
});

test('his reply is confirmed, then silence until his time', () => {
  const thread = [msg(10, bot, 'x\n-# PM ask · changes r4'), msg(11, ed, 'on it, 6pm', '2026-12-14T09:35:00Z')];
  const d = decide({ row, s, st: threadState(thread, 'changes r4', { botId: '1', editorId: '2' }), now: NOW });
  assert.equal(d.type, 'eta');
  assert.equal(d.at, ist('2026-12-14T18:00'));
  assert.match(d.text, /Noted: \*\*Fotor × Chris\*\* \(Chris\) by Mon 14 Dec 6:00 pm IST/);
  const after = [...thread, msg(12, bot, `ok\n-# PM eta · changes r4 · ${d.at}`)];
  assert.equal(decide({ row, s, st: threadState(after, 'changes r4', { botId: '1' }), now: ist('2026-12-14T18:20') }), null);
  const late = decide({ row, s, st: threadState(after, 'changes r4', { botId: '1' }), now: ist('2026-12-14T19:00') });
  assert.equal(late.type, 'late');
  assert.match(late.text, /you said Mon 14 Dec 6:00 pm IST, and the revised cut isn't done yet/);
});

test('no reply: one nudge after 3 hours, then daily, only in the video thread', () => {
  const thread = [msg(10, bot, 'x\n-# PM ask · changes r4', '2026-12-14T09:30:00Z')];
  const st = threadState(thread, 'changes r4', { botId: '1' });
  assert.equal(decide({ row, s, st, now: ist('2026-12-14T16:00') }), null);
  const n = decide({ row, s, st, now: ist('2026-12-14T18:30') });
  assert.equal(n.type, 'noeta');
  const d1 = decide({ row, s, st, now: ist('2026-12-15T16:00') });
  assert.equal(d1.type, 'noeta-daily'); assert.equal(d1.day, 1); assert.equal(d1.also, undefined);
  assert.notEqual(n.text, d1.text);
});

test('open checklist numbers come from the reactions', () => {
  const list = msg(13, bot, '📋 **Checklist · round 4**\n1️⃣ a\n2️⃣ b\n3️⃣ c\n-# PM checklist · changes r4', undefined, [
    { emoji: { name: '1️⃣' }, count: 2, me: true }, { emoji: { name: '2️⃣' }, count: 1, me: true }, { emoji: { name: '3️⃣' }, count: 2, me: true },
  ]);
  const st = threadState([msg(10, bot, 'x\n-# PM ask · changes r4'), list], 'changes r4', { botId: '1' });
  assert.deepEqual(openItems(st.checklist, 3), [2]);
});

test('personal video, go-live tomorrow and behind: every 3 hours, saying what is open', () => {
  const r2 = { title: '7 REPOS FOR MOTION DESIGN', creator: 'Valerie', goLive: '2026-12-15', sponsored: false };
  const st = threadState([msg(10, bot, 'x\n-# PM ask · changes r4', '2026-12-14T05:00:00Z')], 'changes r4', { botId: '1' });
  const d = decide({ row: r2, s, st, now: NOW });
  assert.equal(d.type, 'urgent');
  assert.match(d.text, /goes live Tue 15 Dec \(TOMORROW\), and the revised cut isn't done yet/);
});

test('long-gone videos get nothing', () => {
  assert.equal(decide({ row: { ...row, goLive: '2026-12-01' }, s, st: threadState([], 'changes r4'), now: NOW }), null);
});

test('IST times read naturally', () => { assert.equal(niceIst(ist('2026-12-15T14:00')), 'Tue 15 Dec 2:00 pm IST'); });

// Harsh, Dec 14: a sponsored video goes live when the brand approves it, so no date and no "goes live" pressure
test('sponsored video: never a go-live date, never the 3-hourly push', () => {
  const sp = { ...row, goLive: '2026-12-15', sponsored: true };
  const ask = decide({ row: sp, s, st: threadState([], 'changes r4'), now: NOW, items: ['a'] });
  assert.doesNotMatch(ask.text, /goes live|TOMORROW|TODAY/);
  assert.match(ask.text, /the changes are in\.\nReply here/);
  const st = threadState([msg(10, bot, 'x\n-# PM ask · changes r4', '2026-12-14T05:00:00Z')], 'changes r4', { botId: '1' });
  const d = decide({ row: sp, s, st, now: NOW });
  assert.equal(d.type, 'noeta');
  assert.doesNotMatch(d.text, /goes live|TOMORROW/);
  // an old POST DATE never silences a sponsored video's reminders either
  assert.ok(decide({ row: { ...sp, goLive: '2026-12-01' }, s, st, now: NOW }));
});

test('sponsored: a Brand × Creator title or a matching brand deal', () => {
  assert.equal(isSponsored({ title: 'Fotor × Chris' }), true);
  assert.equal(isSponsored({ title: '7 REPOS FOR MOTION DESIGN', creator: 'Valerie' }), false);
  assert.equal(isSponsored({ title: 'UPFLUENCE DUNCAN 2', creator: 'Duncan' }, [{}], () => ({ id: 'd' })), true);
});
