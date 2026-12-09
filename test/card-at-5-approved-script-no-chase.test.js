import test from 'node:test';
import assert from 'node:assert/strict';
import { cardWaitsOnBrand } from '../lib/heartbeat.js';

// AI Inspo x Duncan, Dec 9: script approved Nov 25 (sent Nov 23), card left at 5, follow-up chased the script approval
test('a card at 5 whose script the brand already approved does not wait on a script approval', () => {
  const deal = { stage: 'Script Approved', scriptSent: '2026-11-23', scriptApproved: '2026-11-25' };
  assert.equal(cardWaitsOnBrand({ num: 5 }, null, deal), false);
});

test('a card at 5 with a newer script sent after the approval still waits on the brand (next reel)', () => {
  const deal = { scriptSent: '2026-12-02', scriptApproved: '2026-11-25' };
  assert.equal(cardWaitsOnBrand({ num: 5 }, null, deal), true);
});

test('a card at 5 with no approval waits on the brand; 9 and a sent cut always do', () => {
  assert.equal(cardWaitsOnBrand({ num: 5 }, null, { scriptSent: '2026-11-23' }), true);
  assert.equal(cardWaitsOnBrand({ num: 9 }, null, { scriptApproved: '2026-11-25' }), true);
  assert.equal(cardWaitsOnBrand(null, '2026-12-01T10:00:00Z', {}), true);
  assert.equal(cardWaitsOnBrand({ num: 6 }, null, {}), false);
  assert.equal(cardWaitsOnBrand(null, null, {}), false);
});
