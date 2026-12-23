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

import { billState, stamp, stampedThisBuild } from '../lib/billstate.js';
import { invoiceFacts } from '../lib/memory.js';
import { autoSendDue } from '../lib/invoicing.js';

test('one billing state: half paid means $950 still owed, and memory is told so', () => {
  const deal = { finalRate: 1900, stripeInvoices: 'final | in_a | paid | 950\nextra | in_b | draft | 950' };
  assert.equal(billState(deal).owedAfterPaid, 950);
  assert.match(invoiceFacts(deal), /Still owed: \$950/);
  assert.doesNotMatch(invoiceFacts(deal), /Paid in full/);
});

test('a stop from an older build is tried again; one from this build is not', () => {
  const base = { stage: 'Posted', postedLinks: 'https://x.com/a', creator: 'Chris', stripeInvoices: 'extra | in_b | draft | 950' };
  const list = [{ part: 'extra', status: 'draft', amount: 950 }];
  assert.equal(autoSendDue({ ...base, nextAction: "Posted, but the invoice didn't go on its own: old" }, list), true);
  assert.equal(autoSendDue({ ...base, nextAction: stamp("Posted, but the invoice didn't go on its own: now") }, list), false);
  assert.equal(stampedThisBuild(stamp('x')), true);
});
