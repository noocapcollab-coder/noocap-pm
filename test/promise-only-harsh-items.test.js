// Bug hunter Dec 2 (09:00 UTC): the 07:26 UTC test bank run still scored capcut-lindsay-names-harsh-dec1 "not fixed
// yet" after 9438e37. The writer drafted "We are checking the DM automation and we will send over the OneLink, the
// Dreamina giveaway comment information, and the first video's Ad Code. We will also provide the W-9 and invoice for
// payment": checkDraft let it through because 'checking' was missing from the progressive branch, the ad code sat more
// than 50 characters after 'send', and a bare "we will provide the W-9 and invoice" matched nothing. The OneLink, ad
// codes, the W-9 and the invoice are things only Harsh gives (rules 6, 89), so a promise to send them is held.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, promisesWork } from '../lib/outbox.js';

const draft = "Hi Sophie,\n\nThanks for following up on this. We are checking the DM automation and we will send over the OneLink, the Dreamina giveaway comment information, and the first video's Ad Code. We will also provide the W-9 and invoice for payment, and we look forward to receiving the new brief for the third video.\n\nBest,\nLindsay's Team";

test('the 07:26 UTC test bank draft is held for Harsh', () => {
  assert.ok(checkDraft({ body: draft, creator: 'Lindsay' }).issues.length);
});

test('checking then sending, and promising the W-9, invoice, OneLink or a far-off ad code are each promises', () => {
  assert.ok(promisesWork('We are checking the DM automation and we will send over the OneLink.'));
  assert.ok(promisesWork('We will also provide the W-9 and invoice for payment.'));
  assert.ok(promisesWork("We will send over the OneLink, the giveaway comment information, and the first video's Ad Code."));
  assert.ok(promisesWork('We will share the affiliate link with you.'));
});

test('conditional invoice steps, questions and plain facts stay allowed', () => {
  assert.equal(promisesWork('Once we have your billing details, we will send the invoice.'), false);
  assert.equal(promisesWork('As soon as we receive the company name, we will prepare the invoice.'), false);
  assert.equal(promisesWork('Should we send the W-9 to you or to finance?'), false);
  assert.equal(promisesWork('Here is the OneLink: https://example.com/x'), false);
  assert.equal(promisesWork('Please find the invoice attached.'), false);
});
