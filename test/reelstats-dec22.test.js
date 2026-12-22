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
  assert.match(out, /Videos added today: 3\* \(2 reels, 1 carousel\)/);
  assert.match(out, /\*Lindsay\*: 2 \(1 reel, 1 carousel\)\n1\) 🎬 A\n2\) 🖼️ B/);
  assert.match(out, /\*Duncan\*: 1 \(1 reel, 0 carousels\)/);
  assert.equal(formatAdded(summarize([], {}), 'today'), '📥 No videos were added from WhatsApp today.');
});

test('typos and short questions still reach the count (Harsh, Dec 22 WhatsApp)', async () => {
  const { addedQuestion, kindAsked, formatAdded, summarize } = await import('../lib/reelstats.js');
  for (const q of ['How many added today?', 'How many carsouels added today?', 'how many carsouels added today for lindsay?', 'what did we add for chris']) assert.equal(addedQuestion(q), true, q);
  assert.equal(addedQuestion('add Fotor to the sheet please'), false);
  assert.equal(kindAsked('How many carsouels added today?'), 'carousel');
  assert.equal(kindAsked('reels added today'), 'reel');
  assert.equal(kindAsked('how many added today'), '');
  const s = summarize([{ creator: 'Lindsay', title: 'DEEPSEEK', kind: 'carousel', at: '2026-12-22T16:29:00Z' }, { creator: 'Lindsay', title: 'R', kind: 'reel', at: '2026-12-22T10:00:00Z' }], { from: '2026-12-22', to: '2026-12-22', kind: 'carousel' });
  assert.equal(formatAdded(s, 'for Lindsay today', 'carousel'), '📥 *Carousels added for Lindsay today: 1*\n\n*Lindsay*: 1\n1) 🖼️ DEEPSEEK');
});
