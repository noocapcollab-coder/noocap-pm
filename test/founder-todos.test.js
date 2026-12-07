import test from 'node:test';
import assert from 'node:assert/strict';
import { checklistText, NUMS } from '../lib/foundertodos.js';

test('one checklist per founder: numbered open tasks, done ones struck through', () => {
  const t = checklistText('<@1>', [
    { task: 'Send the HubSpot contract to Duncan', client: 'Duncan', due: '2026-12-19', status: 'Open' },
    { task: 'Close the Coco deal', client: 'Valeri', due: '2026-12-01', status: 'Open' },
    { task: 'Share the raw footage folder', client: 'Duncan', status: 'Done' },
  ], { today: '2026-12-08' });
  assert.match(t, /^📋 <@1> · \*\*2 open\*\*/);
  assert.match(t, new RegExp(`${NUMS[0]} Send the HubSpot contract to Duncan\\n-# Duncan · due 19 Dec`));
  assert.match(t, /Close the Coco deal\n-# Valeri · due 1 Dec ⚠️/);
  assert.match(t, /✅ ~~Share the raw footage folder~~/);
  assert.match(t, /Tap a number below/);
});

test('a tap counts when someone besides the bot reacted, with or without U+FE0F', async () => {
  const { humanTapped } = await import('../lib/foundertodos.js');
  assert.equal(humanTapped([{ emoji: { name: '6⃣' }, count: 2, me: true }], '6️⃣'), true);
  assert.equal(humanTapped([{ emoji: { name: '6️⃣' }, count: 1, me: true }], '6️⃣'), false);
  assert.equal(humanTapped([], '6️⃣'), false);
});
