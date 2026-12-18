// System check Dec 18 morning, Zeely AI x Duncan: Victoria said on Nov 13 that the second half was sent and never sent
// proof. Our later emails made paymentClaimPending false, so the Dec 17 auto-sent chase asked "when can we expect that
// payment" with no word about her claim. The chase still goes (rule 80) but asks for the transfer confirmation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paymentClaimOpen } from '../lib/heartbeat.js';

test('a recorded "we paid" claim shapes the chase even after our own later emails', () => {
  const zeely = { nextAction: 'Brand says it paid but sent no proof: waiting for their payment confirmation (Stripe invoice still shows sent, not paid)', memory: '', lastBrand: '2026-11-18T20:22:00.000Z', lastOur: '2026-12-10T10:00:00.000Z' };
  assert.equal(paymentClaimOpen(zeely), true);
  assert.equal(paymentClaimOpen({ nextAction: 'Waiting for payment', memory: 'OPEN NOW: Waiting on brand: payment of INV-004' }), false);
});
