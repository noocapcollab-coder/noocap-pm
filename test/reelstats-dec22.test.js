import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDoneLine, itemsFromChat, summarize } from '../lib/reelstats.js';

test('videos added from WhatsApp are counted per creator and per day (Harsh, Dec 22)', () => {
  assert.deepEqual(parseDoneLine('✅ Filled Lindsay\'s NA reel slot for Mon 21 Dec: "5 FREE GITHUB REPOS" with the transcript'), { kind: 'reel', title: '5 FREE GITHUB REPOS' });
  assert.deepEqual(parseDoneLine('✅ Added to Duncan\'s board as a new carousel for Sat 26 Dec: "CLAUDE SKILLS"'), { kind: 'carousel', title: 'CLAUDE SKILLS' });
  assert.equal(parseDoneLine('↩️ Already on Chris\'s board: "X"'), null);
  const msgs = [
    { role: 'assistant', meta: 'reel-done', creator: 'Lindsay', at: '2026-12-22T05:00:00Z', content: '✅ Filled Lindsay\'s NA reel slot for Mon: "A"\n✅ Filled Lindsay\'s NA reel slot for Tue: "B"' },
    { role: 'assistant', meta: 'reel-done', creator: 'Duncan', at: '2026-12-21T20:00:00Z', content: '✅ Added to Duncan\'s board as a new reel for Sat: "C"' },
  ];
  const items = itemsFromChat(msgs, 'Pratham');
  items.push({ creator: 'Lindsay', title: 'A', kind: 'reel', at: '2026-12-22T05:00:01Z' });
  const s = summarize(items, { from: '2026-12-22', to: '2026-12-22' });
  assert.equal(s.total, 3);
  assert.equal(s.by_creator.Lindsay.reels, 2);
  assert.equal(s.by_creator.Duncan.reels, 1);
  assert.equal(summarize(items, { from: '2026-12-22', to: '2026-12-22', creator: 'lindsay' }).total, 2);
});

test('"how many videos did we add today" is caught and answered per client with titles (Harsh, Dec 22)', async () => {
  const { addedQuestion, rangeFor, formatAdded, summarize } = await import('../lib/reelstats.js');
  assert.equal(addedQuestion('How many video did we added today?'), true);
  assert.equal(addedQuestion('how many reels for lindsay added this week'), true);
  assert.equal(addedQuestion('how many videos are scheduled today'), false);
  assert.equal(addedQuestion('add this https://www.instagram.com/reel/X/'), false);
  assert.deepEqual(rangeFor('what did we add yesterday', '2026-12-22'), { from: '2026-12-21', to: '2026-12-21', label: 'yesterday' });
  const s = summarize([
    { creator: 'Lindsay', title: 'A', kind: 'reel', at: '2026-12-22T05:00:00Z' },
    { creator: 'Lindsay', title: 'B', kind: 'carousel', at: '2026-12-22T06:00:00Z' },
    { creator: 'Duncan', title: 'C', kind: 'reel', at: '2026-12-22T07:00:00Z' },
  ], { from: '2026-12-22', to: '2026-12-22' });
  const out = formatAdded(s, 'today');
  assert.match(out, /^📥 \*Added today\*\n🎬 Videos: \*2\*\n🖼️ Carousels: \*1\*/);
  assert.match(out, /\*Lindsay\*: 1 video, 1 carousel\n🎬 Videos \(1\)\n1\) A\n🖼️ Carousels \(1\)\n1\) B/);
  assert.match(out, /\*Duncan\*: 1 video, 0 carousels\n🎬 Videos \(1\)\n1\) C/);
  assert.equal(formatAdded(summarize([], {}), 'today'), '📥 Nothing was added from WhatsApp today: 0 videos, 0 carousels.');
});

test('typos and short questions still reach the count (Harsh, Dec 22 WhatsApp)', async () => {
  const { addedQuestion, kindAsked, formatAdded, summarize } = await import('../lib/reelstats.js');
  for (const q of ['How many added today?', 'How many carsouels added today?', 'how many carsouels added today for lindsay?', 'what did we add for chris']) assert.equal(addedQuestion(q), true, q);
  assert.equal(addedQuestion('add Fotor to the sheet please'), false);
  assert.equal(kindAsked('How many carsouels added today?'), 'carousel');
  assert.equal(kindAsked('reels added today'), 'reel');
  assert.equal(kindAsked('how many added today'), '');
  const s = summarize([{ creator: 'Lindsay', title: 'DEEPSEEK', kind: 'carousel', at: '2026-12-22T16:29:00Z' }, { creator: 'Lindsay', title: 'R', kind: 'reel', at: '2026-12-22T10:00:00Z' }], { from: '2026-12-22', to: '2026-12-22', kind: 'carousel' });
  assert.equal(formatAdded(s, 'today for Lindsay'), '📥 *Added today for Lindsay*\n🎬 Videos: *0*\n🖼️ Carousels: *1*\n\n*Lindsay*: 0 videos, 1 carousel\n🖼️ Carousels (1)\n1) DEEPSEEK');
});

test('dates and weekdays in the question pick the day (Harsh, Dec 23)', async () => {
  const { rangeFor } = await import('../lib/reelstats.js');
  const T = '2026-12-23'; // a Wednesday
  const day = (q) => { const r = rangeFor(q, T); return `${r.from}..${r.to}`; };
  assert.equal(day('how many added on 22nd tuesday'), '2026-12-22..2026-12-22');
  assert.equal(day('how many added tuesday 22nd'), '2026-12-22..2026-12-22');
  assert.equal(day('how many added on the 21st'), '2026-12-21..2026-12-21');
  assert.equal(day('how many added monday'), '2026-12-21..2026-12-21');
  assert.equal(day('how many added 21 dec'), '2026-12-21..2026-12-21');
  assert.equal(day('how many added dec 20'), '2026-12-20..2026-12-20');
  assert.equal(day('how many added 21st to 22nd'), '2026-12-21..2026-12-22');
  assert.equal(day('how many added from monday to today'), '2026-12-21..2026-12-23');
  assert.equal(day('how many added on 28th'), '2026-11-28..2026-11-28');
  assert.equal(day('how many added yesterday'), '2026-12-22..2026-12-22');
  assert.equal(day('how many added today'), '2026-12-23..2026-12-23');
  assert.equal(day('how many added this week'), '2026-12-17..2026-12-23');
  assert.equal(day('how many 3 videos added'), '2026-12-23..2026-12-23');
  assert.equal(rangeFor('how many added on 22nd tuesday', T).label, 'yesterday');
  assert.equal(rangeFor('how many added on 21st', T).label, 'on Monday 21 Dec');
});
