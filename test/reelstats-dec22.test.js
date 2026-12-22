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
