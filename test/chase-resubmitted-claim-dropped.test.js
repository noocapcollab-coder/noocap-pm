// ChatGPT x Duncan, Dec 11 19:05 UTC (morning check Dec 12, rule 86): the auto-sent payment chase told Delton "We've
// resubmitted the Vendor Form for The Build Room Inc. and confirmed the email address noocapcollab@gmail.com in the
// Trolley setup", which nobody on our side had said after his Dec 9 ask. "re-" forms of a done-step claim count too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { claimsSetupDone, dropDoneClaims } from '../lib/outbox.js';

const body = "Hi Delton,\n\nWe've resubmitted the Vendor Form for The Build Room Inc. and confirmed the email address noocapcollab@gmail.com in the Trolley setup. Invoice INV-004 for $1,800 sent on November 5th is still open on our end, so could you let us know when we can expect the payment to be processed?\n\nBest,\nDuncan's Team";

test('a resubmitted-form claim is a done-step claim', () => {
  assert.equal(claimsSetupDone(body), true);
  assert.equal(claimsSetupDone('We have re-submitted the W-9 form to your finance team.'), true);
  assert.equal(claimsSetupDone('Once we have resubmitted the form, we will let you know.'), false);
});

test('the chase keeps the payment question and loses the claim', () => {
  const out = dropDoneClaims(body);
  assert.ok(!/resubmitted/i.test(out));
  assert.ok(/INV-004 for \$1,800/.test(out));
  assert.ok(/when we can expect the payment/.test(out));
});
