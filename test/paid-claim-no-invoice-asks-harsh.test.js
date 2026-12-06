// ElevenLabs x Valeri, Dec 6 (night check): Yulia said "the previous collaboration has already been paid" about a deal we
// never invoiced, and the PM auto-sent a payment_proof_ask asking her for a bank receipt. With no invoice of ours on the
// deal, a "we already paid" goes to Harsh instead of a receipt request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ourInvoiceOnRecord } from '../lib/inbox.js';

test('a deal with no invoice date, number, amount or Stripe invoice has no invoice of ours', () => {
  assert.equal(ourInvoiceOnRecord({ stage: 'Posted', invoiceSent: '', invoiceNumber: '', stripeInvoices: '', invoiceAmount: null }), false);
  assert.equal(ourInvoiceOnRecord({}), false);
});

test('any invoice trace counts as billed', () => {
  assert.equal(ourInvoiceOnRecord({ invoiceSent: '2026-11-20' }), true);
  assert.equal(ourInvoiceOnRecord({ invoiceNumber: 'INV-005' }), true);
  assert.equal(ourInvoiceOnRecord({ stripeInvoices: 'full | in_1 | sent | 900' }), true);
  assert.equal(ourInvoiceOnRecord({ invoiceAmount: 900 }), true);
});

test('the payment_confirmed path checks for our invoice before the auto receipt request', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../lib/inbox.js', import.meta.url), 'utf8');
  const guard = src.indexOf('!hasProof && !ourInvoiceOnRecord(deal)');
  const ask = src.indexOf('[template:payment_proof_ask]');
  assert.ok(guard > 0 && ask > guard);
});
