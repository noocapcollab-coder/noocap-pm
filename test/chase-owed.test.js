import test from 'node:test';
import assert from 'node:assert/strict';
import { chaseOwed } from '../lib/heartbeat.js';

test('an invoice with no amount on the deal is still chased (Sourceful x Duncan, Dec 18)', () => {
  assert.equal(chaseOwed({ invoiceSent: '2026-10-11', stripeInvoices: '', memory: 'HISTORY:<br />2026-12-03 us sent another follow-up about the unpaid invoice.' }), true);
});
test('a deal whose Stripe parts are all paid is not chased', () => {
  assert.equal(chaseOwed({ invoiceSent: '2026-11-28', stripeInvoices: 'final | in_1 | paid | 1500' }), false);
});
test('an open Stripe part is chased', () => {
  assert.equal(chaseOwed({ invoiceSent: '2026-11-28', stripeInvoices: 'final | in_1 | sent | 1500' }), true);
});
test('the brand saying it paid does not stop the chase until the money lands (Harsh, Dec 22)', () => {
  assert.equal(chaseOwed({ invoiceSent: '2026-10-11', memory: '2026-12-05 brand: Payment was completed today.' }), true);
});
