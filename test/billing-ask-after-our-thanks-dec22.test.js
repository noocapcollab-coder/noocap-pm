// KooKo AI x Valeri, Dec 22 morning check: we thanked Sophia for the approval at 21:25 UTC, then the billing step drafted
// billing_on_approval ("Thanks for approving the video. We'll get it posted as soon as possible") 22 minutes later.
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.PAYMENT_KEYS_SECRET ||= 'test-secret-for-the-safety-checks-only-0123456789';
const { billingAskIsPlain } = await import('../lib/invoicing.js');

test('approval already answered by us: plain billing ask, no second thank-you', () => {
  assert.equal(billingAskIsPlain({ lastBrand: '2026-12-21T10:41:00Z', lastOur: '2026-12-21T21:25:00Z' }), true);
});
test('approval still unanswered: the thank-you template carries the ask', () => {
  assert.equal(billingAskIsPlain({ lastBrand: '2026-12-21T10:41:00Z', lastOur: '2026-12-18T10:55:00Z' }), false);
});
test('a billing ask already went: plain reminder', () => {
  assert.equal(billingAskIsPlain({ billingRequested: '2026-12-18', lastBrand: '2026-12-21T10:41:00Z', lastOur: '2026-12-18T10:55:00Z' }), true);
});
