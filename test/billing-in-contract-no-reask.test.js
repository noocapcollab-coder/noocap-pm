// Bug hunter, Dec 3: CapCut x Lindsay (BD Posted, $3,000). Our Dec 1 email asked Sophie for billing info; she answered
// that the billing details are in the signed contract and attached a W-9 for us to fill in (rule 89: the invoice and the
// W-9 are Harsh's to give). The deal's memory says so on its BILLING line, but Billing Details stayed empty, so once the
// 3-day gap ran out (Dec 4) the heartbeat's Invoices step would auto-send billing_after_post asking her again for the
// details she already pointed us to (lesson "No repeat billing-details requests if already provided or requested").
// A BILLING line that says the details are in the contract or on a form is now treated as answered: no ask, Harsh is told.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billingPointedElsewhere } from '../lib/invoicing.js';

const capcut = "AGREED: Rate: $3000.\n\nHISTORY:\n2026-12-01 brand directed us to the signed contract and W-9 form for billing.\n\nBILLING: Brand stated billing details are in the signed contract and attached a W-9 form to be completed for the invoice; invoice status is not yet.\n\nOPEN NOW: We owe: script";

test('billing details that the brand says are in the contract or a W-9 count as answered (CapCut x Lindsay, Dec 3)', () => {
  assert.ok(billingPointedElsewhere(capcut));
  assert.ok(billingPointedElsewhere('BILLING: The brand said its billing information is in the agreement.'));
  assert.ok(billingPointedElsewhere('BILLING: Brand asked us to fill in their vendor form for payment.'));
  assert.ok(billingPointedElsewhere('BILLING: Brand already provided billing details in the earlier thread.'));
});

test('a BILLING line with nothing from the brand still lets the ask go', () => {
  assert.ok(!billingPointedElsewhere('BILLING: not yet'));
  assert.ok(!billingPointedElsewhere('BILLING: We asked for billing details on Dec 1; no answer yet.'));
  assert.ok(!billingPointedElsewhere('AGREED: per the signed contract, $1,200.\n\nBILLING: not yet'));
  assert.ok(!billingPointedElsewhere(''));
});
