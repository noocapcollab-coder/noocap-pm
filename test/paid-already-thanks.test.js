import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Emergent x Chris, Dec 9: Stripe marked INV-008 paid in the morning, Karan asked in the evening to confirm receipt,
// and the PM only logged it. A brand payment email on an already-paid deal now gets the fixed thank-you.
test('an already-paid deal still thanks the brand that writes about the payment', () => {
  const src = readFileSync(new URL('../lib/inbox.js', import.meta.url), 'utf8');
  const i = src.indexOf('if (paidAlready(deal)) {');
  assert.ok(i > 0);
  const block = src.slice(i, src.indexOf('break;', i));
  assert.match(block, /if \(fromBrand\) \{ try \{ thanks = await paymentThanks\(/);
  assert.match(block, /no second alert/);
  assert.doesNotMatch(block, /await say\(/);
});
