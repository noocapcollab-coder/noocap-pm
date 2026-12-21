import test from 'node:test';
import assert from 'node:assert/strict';
import { invoiceRevision, revisionSafe, reissueBody } from '../lib/invoicing.js';

test('a brand asking for the invoice at another amount is read (Luma AI x Chris #2, Dec 22)', () => {
  assert.equal(invoiceRevision('For now, could you please revise the invoice to $1,300 instead of $1,500 so we can submit it for payment processing?'), 1300);
  assert.equal(invoiceRevision('Please update the invoice amount to USD 800'), 0); // no $ sign: not guessed
  assert.equal(invoiceRevision('Please update the invoice amount to $800.'), 800);
  assert.equal(invoiceRevision('We can pay $1,300 instead of $1,500, please send a new invoice'), 1300);
  assert.equal(invoiceRevision('Thanks, the invoice for $1,500 is received'), 0);
  assert.equal(invoiceRevision('Could you revise the script to mention $50 off?'), 0);
});
test('the PM changes it alone only when it lowers the fee by at most half', () => {
  assert.equal(revisionSafe(1300, 1500), true);
  assert.equal(revisionSafe(1700, 1500), false);
  assert.equal(revisionSafe(500, 1500), false);
});
test('the reply says it is revised as asked', () => {
  assert.match(reissueBody({ name: 'Upendra', oldNumbers: ['INV-018'], amount: 1300, company: 'NJ Agency', creator: 'Chris', revisedFrom: 1500 }), /As you asked, the invoice is now revised to \$1,300 instead of \$1,500, and it replaces the earlier invoice \(INV-018\), which is now cancelled\.\n\nThe revised invoice is attached/);
});
