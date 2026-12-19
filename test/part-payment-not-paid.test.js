import test from 'node:test';
import assert from 'node:assert/strict';
import { invoicesSettleDeal, readInvoices } from '../lib/invoicing.js';

// System check Dec 19: CapCut x Lindsay ($3,000 for 3 videos) went to Paid when INV-012 ($2,000, videos 1-2) was paid,
// though video 3 was still with the brand and its $1,000 still owed.
test('a hand-raised invoice for part of the fee does not settle the deal', () => {
  const list = readInvoices('extra | in_1Ujy2DD8omxaarUz8T3O74YL | paid | 2000');
  assert.equal(invoicesSettleDeal(list, 3000), false);
});
test('a hand-raised invoice for the whole fee settles it (Tripo 3D x Lindsay, $1,500)', () => {
  assert.equal(invoicesSettleDeal(readInvoices('extra | in_1Ui8ypD8omxaarUztyOUeJSo | paid | 1500'), 1500), true);
});
test('upfront + final both paid settles it; an unpaid part does not', () => {
  assert.equal(invoicesSettleDeal(readInvoices('upfront | in_a | paid | 500\nfinal | in_b | paid | 500'), 1000), true);
  assert.equal(invoicesSettleDeal(readInvoices('upfront | in_a | paid | 500\nfinal | in_b | sent | 500'), 1000), false);
});
