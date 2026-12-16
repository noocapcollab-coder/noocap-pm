// Riverside x Duncan, Dec 15 (morning check Dec 16): a payment chase claimed the live Short's title, pinned comment
// and tag were changed though nobody on our side said so. Such claims are done-claims: held in replies, dropped from chases.
import test from 'node:test';
import assert from 'node:assert/strict';
import { claimsSetupDone, dropDoneClaims } from '../lib/outbox.js';

test('post changes claimed as done count as done-claims', () => {
  assert.ok(claimsSetupDone('We\'ve made those changes to the YouTube Short: the title now reads "Claude edited this whole video for me?" and we\'ve added a pinned comment with the Riverside link and your DUNCAN coupon code.'));
  assert.ok(claimsSetupDone("We've also tagged Riverside on the video."));
  assert.ok(claimsSetupDone('We have updated the video title as you asked.'));
});

test('plans and cut emails are not done-claims', () => {
  assert.equal(claimsSetupDone("Once it's live, we'll add a pinned comment with the link and tag you."), false);
  assert.equal(claimsSetupDone('Here is the revised cut with the thumbnail text updated to "Claude edited this whole video for me?".'), false);
});

test('a payment chase keeps only the payment question', () => {
  const body = 'Hi Jackie,\n\nThanks for forwarding to finance. We\'ve made those changes to the YouTube Short: the title now reads "X" and we\'ve added a pinned comment with the link. We\'ve also tagged Riverside on the video.\n\nThe invoice for $1,600 went out on December 11th. Could you let us know when we can expect payment to come through?\n\nBest,\nDuncan\'s Team';
  const out = dropDoneClaims(body);
  assert.doesNotMatch(out, /pinned comment|tagged|title now/);
  assert.match(out, /when we can expect payment/);
});
