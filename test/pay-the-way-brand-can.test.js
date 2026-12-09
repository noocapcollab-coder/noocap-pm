// Bug hunter, Dec 9: PM LESSONS 'Pay the way the brand said it can pay' (Dreamina x Chris, Dec 6) had no code guard.
// Jenny wrote that their US entity does not process bank transfers and asked for a PayPal link; asksOtherPayment saw
// both words, said 'any', and the PM drafted Chris's bank details for INV-013.
import test from 'node:test';
import assert from 'node:assert/strict';
import { asksOtherPayment, refusedMethods, pickDetails } from '../lib/invoiceguard.js';

const jenny = 'Hi, our US entity does not process bank transfers, so a PayPal link would be preferable for INV-013.';

test('a method the brand cannot use is never the one asked for (Dreamina x Chris, Dec 6)', () => {
  assert.deepEqual(refusedMethods(jenny), ['Bank transfer']);
  assert.equal(asksOtherPayment(jenny), 'PayPal');
  assert.equal(asksOtherPayment('Bank transfers are not supported for us, can we pay via PayPal?'), 'PayPal');
  assert.equal(asksOtherPayment('We cannot use PayPal, please send your bank details for the wire.'), 'Bank transfer');
});

test('an open ask for either method is unchanged', () => {
  assert.deepEqual(refusedMethods('Can you share your bank details or PayPal?'), []);
  assert.equal(asksOtherPayment('Can you share your bank details or PayPal?'), 'any');
  assert.equal(asksOtherPayment('We only pay by bank transfer.'), 'Bank transfer');
});

test('with only bank details on file, a PayPal-only brand would get bank details: the guard must see it', () => {
  const row = { 'Account Holder Name': 'Chris C', 'Bank Name': 'Chase', 'Account Number / IBAN': '000' };
  const pick = pickDetails(row, asksOtherPayment(jenny));
  assert.equal(pick.sent, 'Bank transfer');
  assert.ok(refusedMethods(jenny).includes(pick.sent));
});
