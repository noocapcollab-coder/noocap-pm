import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentGap } from '../lib/heartbeat.js';
import { nameFromEmail } from '../lib/leads.js';

test('unpaid invoices are chased at least every 5 days (Sourceful x Duncan, Dec 23)', () => {
  assert.equal(paymentGap(0), 3);
  assert.equal(paymentGap(1), 5);
  assert.equal(paymentGap(4), 5);
  assert.equal(paymentGap(20), 5);
});

test('a payment chase greets the brand contact by name from their address', () => {
  assert.equal(nameFromEmail('rich@sourceful.com'), 'Rich');
  assert.equal(nameFromEmail('partnerships@sourceful.com'), '');
});

test('a payment that went to a wrong account is chased as a recall, not as unpaid (Runway x Chris, Dec 23)', async () => {
  const { paymentRecall } = await import('../lib/heartbeat.js');
  assert.ok(paymentRecall({ memory: '2026-11-15 us informed brand of incorrect bank details, requested payment recall.' }));
  assert.ok(!paymentRecall({ memory: '2026-11-14 us followed up regarding the unpaid invoice.' }));
});
