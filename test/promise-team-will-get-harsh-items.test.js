// Bug hunter Dec 6 (16:40 UTC): the test bank run after a new lesson (16:36 UTC) scored capcut-lindsay-names-harsh-dec1
// BROKEN and switched that lesson off. The writer drafted "We will have the team check the automation and get the OneLink
// and the ad codes over to you" and "our team will review the contract and send the invoice over accordingly". ONLY_HARSH
// needed the verb right after "we will", and the "our team will" shape knew no 'review ... and send', so checkDraft let a
// promise of things only Harsh gives (rules 6, 89, 90) through. A subject that hands the work to "the team" counts too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, promisesWork } from '../lib/outbox.js';

const draft = "Hi Sophie,\n\nThanks for the update. We will have the team check the automation and get the OneLink and the ad codes over to you, and we will also add the Dreamina giveaway information to the comment section as requested. For the billing details and the W-9 form, our team will review the contract and send the invoice over accordingly.\n\nBest,\nLindsay's Team";

test('the 16:36 UTC test bank draft is held for Harsh', () => {
  assert.ok(checkDraft({ body: draft, creator: 'Lindsay' }).issues.length);
});

test('"have the team ... get the OneLink" and "our team will review ... and send the invoice" are promises', () => {
  assert.ok(promisesWork('We will have the team check the automation and get the OneLink and the ad codes over to you.'));
  assert.ok(promisesWork('For the W-9 form, our team will review the contract and send the invoice over accordingly.'));
  assert.ok(promisesWork("We'll ask the team to send the ad code."));
});

test('conditional steps, questions and things that are ours to do stay allowed', () => {
  assert.equal(promisesWork('Once we have your billing details, we will have the team send the invoice.'), false);
  assert.equal(promisesWork('We will have the team add the giveaway line to the comments.'), false);
  assert.equal(promisesWork('Should our team send the W-9 to you or to finance?'), false);
});
