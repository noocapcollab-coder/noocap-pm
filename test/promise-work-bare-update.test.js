// Bug hunter Dec 2: the 04:17 UTC test bank run scored capcut-chris-corrected-invoice-promise-dec1 broken on
// "We will update the contract and invoice details so that everything matches" and capcut-lindsay-names-harsh-dec1
// on a reply promising to check the automation and send the OneLink, send the ad code and prepare the W-9 and invoice.
// checkDraft let both through; now each is held for Harsh (rules 4, 6, 86, 90).
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, promisesWork, claimsSetupDone } from '../lib/outbox.js';

const chris = "Hi Mia,\n\nWe will update the contract and invoice details so that everything matches consistently.\n\nBest,\nChris's Team";
const lindsay = "Hi Sophie,\n\nThanks for the update. We will check the automation to make sure it is working properly and send the OneLink over to you. We have added the Dreamina giveaway information to the comment section as requested. We will also send over the ad code for the first video, and we are working on completing the W-9 form and preparing the invoice with the correct billing details.\n\nBest,\nLindsay's Team";

test('a bare promise to update the contract and invoice is held', () => {
  assert.ok(promisesWork(chris));
  assert.ok(checkDraft({ body: chris, creator: 'Chris' }).issues.length);
});

test('check-and-send, an ad code promise with "also", and preparing the W-9 are each held', () => {
  assert.ok(promisesWork('We will check the automation to make sure it is working and send the OneLink over to you.'));
  assert.ok(promisesWork('We are working on completing the W-9 form.'));
  const issues = checkDraft({ body: 'Hi Sophie,\n\nWe will also send over the ad code for the first video.\n\nBest,\nLindsay\'s Team', creator: 'Lindsay' }).issues;
  assert.ok(issues.some((x) => /promises to send something later/.test(x)));
  assert.ok(claimsSetupDone('We have added the Dreamina giveaway information to the comment section as requested.'));
  assert.ok(checkDraft({ body: lindsay, creator: 'Lindsay' }).issues.length >= 3);
});

test('questions and plain facts stay allowed', () => {
  assert.equal(promisesWork('Should we update the invoice to match the contract?'), false);
  assert.equal(promisesWork('Please find the invoice attached.'), false);
  assert.equal(claimsSetupDone('Once we have added the information, we will let you know.'), false);
});
