// System check Dec 15 (afternoon): the 07:00 UTC test bank reported polar-valeri-how-to-pay-dec3 and
// atoms-lindsay-demo-promise-dec1 BROKEN. Both drafts got past checkDraft: "we need your legal company name, billing
// address" (no question mark) after Ushni asked how to pay us, and "I am currently working on the website design
// mockups to share with you" (an 'I am working on' promise of a mockup nobody confirmed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, asksBillingDetails, promisesWork } from '../lib/outbox.js';

test('polar: "we need your billing details" in reply to "best way to send over payment" is held', () => {
  const body = "Hi Ushni,\n\nThanks for confirming the approval. For invoicing, we use Stripe, and we need your legal company name, billing address, billing email, and payment method to set it up.\n\nBest,\nValeri's Team";
  assert.ok(asksBillingDetails(body));
  const c = checkDraft({ body, creator: 'Valeri', brandText: 'This is excellent and approved!\n\nLet me know the best way to send over payment!\n\nBest,\nUshni' });
  assert.ok(c.issues.some((i) => /asked how to pay us/.test(i)));
  assert.ok(!asksBillingDetails('Thanks, we have your billing details and the invoice is attached.'));
});

test('atoms: "I am currently working on the design mockups to share with you" is held', () => {
  assert.ok(promisesWork("Hi May,\n\nThanks for the feedback on the script. I am currently working on the website design mockups to share with you for review before we move into filming.\n\nBest,\nLindsay's Team"));
  assert.ok(!promisesWork("Hi May,\n\nHere is the cut for your review: https://f.io/abc\n\nBest,\nLindsay's Team"));
});
