import test from 'node:test';
import assert from 'node:assert/strict';
import { invoiceProblems, paidAmounts } from '../lib/invoiceguard.js';

test('paidAmounts sums paid parts only', () => {
  assert.equal(paidAmounts('final | in_a | paid | 950\nextra | in_b | draft | 950'), 950);
});

test('second half of a paid deal passes the amount check', () => {
  const deal = { finalRate: 1900, deliverables: 'One vertical short-form video', stripeInvoices: 'final | in_a | paid | 950\nextra | in_b | draft | 950' };
  const r = invoiceProblems({ deal, amount: 950, pct: 100, convo: '' }).find((x) => x.k === 'amount-match');
  assert.equal(r.ok, true);
});

test('a wrong amount is still stopped', () => {
  const deal = { finalRate: 1900, deliverables: 'One video', stripeInvoices: 'final | in_a | paid | 950' };
  const r = invoiceProblems({ deal, amount: 700, pct: 100, convo: '' }).find((x) => x.k === 'amount-match');
  assert.equal(r.ok, false);
});
