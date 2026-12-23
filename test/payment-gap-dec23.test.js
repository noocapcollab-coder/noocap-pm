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
