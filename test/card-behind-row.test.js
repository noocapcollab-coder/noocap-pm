import test from 'node:test';
import assert from 'node:assert/strict';
import { cardBehindApprovedRow } from '../lib/trackersync.js';

// Harsh, Dec 7: POLAR - 2 row To Post, card stuck at 9
test('an approved row pulls its card up to To Post', () => {
  assert.ok(cardBehindApprovedRow('9- Approval Brand/Creator', 'To Post'));
  assert.ok(cardBehindApprovedRow('8- Changes', 'To Post'));
  assert.ok(!cardBehindApprovedRow('10- To Post', 'To Post'));
  assert.ok(!cardBehindApprovedRow('12- Posted', 'To Post'));
  assert.ok(!cardBehindApprovedRow('9- Approval Brand/Creator', 'With Brand'));
});
