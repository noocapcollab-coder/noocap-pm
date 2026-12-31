import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paidCents } from '../lib/invoicing.js';
test('an invoice marked paid outside Stripe keeps its amount, never $0', () => {
  assert.equal(paidCents({ status: 'paid', paid_out_of_band: true, amount_paid: 0, total: 100000 }), 100000);
  assert.equal(paidCents({ status: 'paid', amount_paid: 120000, total: 120000 }), 120000);
  assert.equal(paidCents({ status: 'open', amount_paid: 0, total: 5000 }), 0);
});
