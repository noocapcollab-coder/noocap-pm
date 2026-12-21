import test from 'node:test';
import assert from 'node:assert/strict';
import { brandPromisedPayment } from '../lib/heartbeat.js';
import { pastDuePromise } from '../lib/inbox.js';

test('a past-due promise ("before Christmas") never pauses the chase (Katlas x Chris, Dec 22)', () => {
  assert.equal(pastDuePromise('2026-12-14', '2026-12-21'), true);
  assert.equal(pastDuePromise('2026-12-30', '2026-12-21'), false);
  assert.equal(pastDuePromise('', '2026-12-21'), false);
});

test('the chase after a payment promise says it has not arrived yet', () => {
  const d = { invoiceSent: '2026-12-11', lastBrand: '2026-12-21T12:25:00Z', lastOur: '2026-12-19T00:36:00Z' };
  assert.equal(brandPromisedPayment(d), true);
  assert.equal(brandPromisedPayment({ ...d, paidDate: '2026-12-23' }), false);
  assert.equal(brandPromisedPayment({ ...d, lastOur: '2026-12-22T10:00:00Z' }), false);
});

test('a receipt alone is not money in the bank: only Stripe paid closes it (Harsh, Dec 22)', async () => {
  const { proofOnlyPayment } = await import('../lib/inbox.js');
  assert.equal(proofOnlyPayment({ stripePaid: false, upfront: false }), true);
  assert.equal(proofOnlyPayment({ stripePaid: true, upfront: false }), false);
  assert.equal(proofOnlyPayment({ stripePaid: false, upfront: true }), false);
});

test('the undated publish ack exists and is never offered to the reader (KooKo x Valeri, Dec 22)', async () => {
  const R = await import('../lib/replytemplates.js');
  assert.ok(R.TEMPLATE_KEYS.includes('publish_instructions_ack'));
  const f = R.templateField([{ key: 'publish_instructions_ack', active: true, internal: true }, { key: 'publish_date_confirm', active: true }]);
  assert.ok(!f.enum.includes('publish_instructions_ack'));
  assert.ok(f.enum.includes('publish_date_confirm'));
});
