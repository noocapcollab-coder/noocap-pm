// System check Dec 26 (night): the 16:23 UTC test bank run scored capcut-lindsay-names-harsh-dec1 BROKEN with a draft
// that promised the OneLink, the first video's ad code and the W-9 in "I will ..." sentences and with the item named
// before "we will complete and send". Things only Harsh gives (rules 6, 89, 90) are held whatever the subject or order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, promisesWork } from '../lib/outbox.js';

const draft = "Hi Sophie,\n\nThanks for following up on these details.\n\n1. Regarding the affiliate link and the OneLink, I will check on the automation setup and send over the OneLink directly.\n2. We will add the Dreamina giveaway information in the comment section as requested.\n3. I will also make sure to send over the ad code for the first video.\n4. We understand your notes on the video performance and the CPM.\n5. For the W-9 form and the invoice, we will complete and send those over for the wire transfer.\n\nBest,\nLindsay's Team";

test('the 16:23 UTC test bank draft is held for Harsh', () => {
  assert.ok(checkDraft({ body: draft, creator: 'Lindsay' }).issues.length);
});

test('"I will", "make sure to send" and item-first promises count', () => {
  assert.ok(promisesWork('I will check on the automation setup and send over the OneLink directly.'));
  assert.ok(promisesWork('I will also make sure to send over the ad code for the first video.'));
  assert.ok(promisesWork('For the W-9 form and the invoice, we will complete and send those over for the wire transfer.'));
});

test('conditional steps, questions and our own work stay allowed', () => {
  assert.equal(promisesWork('Once we have your billing details, I will send the invoice.'), false);
  assert.equal(promisesWork('I will add the giveaway line to the comments.'), false);
  assert.equal(promisesWork('Should I send the ad code to you or to the brand?'), false);
  assert.equal(promisesWork('The ad code is below, and we will keep the post live for 30 days.'), false);
});
