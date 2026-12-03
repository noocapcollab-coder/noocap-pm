// PM LESSONS (system check, Dec 3): "A platform's 'invoice received, paid out within N days' notice means we wait on
// them". Weglot x Lindsay: Faved's "Invoice to Faved Received ... will be paid out within 30 business days" landed in
// Lindsay's inbox, the contact match set the deal to "Waiting on us" with Needs Check, and the night check had to put it
// back to waiting on Faved. creatorInboxNextAction decides what the deal says for such a brand email.
import test from 'node:test';
import assert from 'node:assert/strict';
import { payoutNotice, creatorInboxNextAction } from '../lib/leads.js';

const faved = 'Invoice to Faved Received\nHi Automate AI Consulting, your invoice for Weglot has been received and will be paid out within 30 business days. Thank you!';

test('a payout notice names the platform\'s own timeline', () => {
  assert.match(payoutNotice(faved), /paid out within 30 business days/i);
});

test('a payout notice leaves the deal waiting on the platform, not on us', () => {
  const r = creatorInboxNextAction({ brand: 'Weglot', creator: 'Lindsay', at: '2026-12-03T17:40:00Z', text: faved });
  assert.equal(r.needsCheck, false);
  assert.match(r.nextAction, /^Waiting on Weglot's payout/);
  assert.doesNotMatch(r.nextAction, /Waiting on us/);
  assert.match(r.nextAction, /30 business days/);
});

test('an ordinary brand email in the creator inbox still waits on us', () => {
  const r = creatorInboxNextAction({ brand: 'Hyper3D', creator: 'Lindsay', at: '2026-11-09T10:00:00Z', text: 'The script went to spam, can you send it again to the client?' });
  assert.equal(r.needsCheck, true);
  assert.match(r.nextAction, /^Waiting on us: Hyper3D wrote in Lindsay's inbox on 2026-11-09/);
});

test('a payout notice that also asks something is still ours to answer', () => {
  assert.equal(payoutNotice('Your invoice was received and will be paid within 30 days. Could you also send the W-9?'), '');
});
