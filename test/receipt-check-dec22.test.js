import test from 'node:test';
import assert from 'node:assert/strict';
import { receiptCheckDue } from '../lib/heartbeat.js';

test('net-45 terms still get one "did it reach you" check-in after a re-send (HoneyBook x Chris, Dec 22)', () => {
  const d = { waitForBrand: true, lastOur: '2026-12-16T08:00:00Z', lastBrand: '2026-12-13T19:38:00Z', chases: 0, days: 6 };
  assert.equal(receiptCheckDue(d), true);
  assert.equal(receiptCheckDue({ ...d, days: 2 }), false);
  assert.equal(receiptCheckDue({ ...d, chases: 1 }), false);
  assert.equal(receiptCheckDue({ ...d, lastBrand: '2026-12-17T10:00:00Z' }), false);
  assert.equal(receiptCheckDue({ ...d, waitForBrand: false }), false);
});
