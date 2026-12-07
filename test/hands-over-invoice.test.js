import test from 'node:test';
import assert from 'node:assert/strict';
import { handsOverInvoice } from '../lib/inbox.js';

// Harsh, Dec 7: CapCut x Lindsay, "share the billing details so we can raise the invoice" counted as the invoice sent
test('asking for billing details is not sending the invoice', () => {
  assert.ok(!handsOverInvoice('Re: Paid Collaboration\nHey Sophie,\n\nCan you please share the billing details so we can raise the invoice for 2 videos\n\nHere\'s the ad code'));
  assert.ok(!handsOverInvoice('We would like to send the invoice for $2,000. Could you share the billing details?'));
  assert.ok(handsOverInvoice('Hi Sophie,\n\nPlease find the invoice for $2,000 attached.'));
  assert.ok(handsOverInvoice("Here's the invoice for the two videos."));
  assert.ok(handsOverInvoice('Invoice INV-015 for CapCut x Lindsay'));
});
