// PM LESSONS "A paid deal stays Paid when the live links go out" (system check Dec 4, Manyfast x Duncan): INV-005 for the
// full $1,600 was paid upfront on Nov 18, yet after the live links went out the deal read "Send the invoice". The
// Posted links send path wrote that Next Action whatever the stage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { linksSentNextAction } from '../lib/outbox.js';

test('a paid deal has nothing left to invoice after the links go out', () => {
  assert.doesNotMatch(linksSentNextAction('Paid', ''), /send the invoice/i);
  assert.doesNotMatch(linksSentNextAction('In Production', '2026-11-18'), /send the invoice/i);
  assert.doesNotMatch(linksSentNextAction('Invoiced', ''), /send the invoice/i);
});

test('an unpaid, uninvoiced deal still raises the invoice', () => {
  assert.equal(linksSentNextAction('Approved', ''), 'Send the invoice');
  assert.equal(linksSentNextAction('Posted', null), 'Send the invoice');
});
