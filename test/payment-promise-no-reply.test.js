// System check Dec 16 night, Tripo 3D x Lindsay: Rajeshwari's "Really sorry for the delay ... The payment will be
// completed within this week" got a Needs-you reply draft from the hourly reply check ("No worries at all ... we'll keep
// an eye out for the payment"). A brand that only promises the payment is owed nothing by email (rule 98).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noReplyNeeded, paymentPromiseOnly } from '../lib/unanswered.js';

const raj = "Hi Team,\n\nReally sorry for the delay in my response and for the delay in the payment\nprocess!\n\nThe payment will be completed within this week.\n\nApologies again for the delay, and thank you so much for your patience and\nunderstanding!\n\nBest regards,\n*Rajeshwari Sardar*\nInfluencer Marketing Associate\n\nOn Mon, 14 Dec, 2026, 12:45 pm noocap collab, <noocapcollab@gmail.com>\nwrote:\n> Hi Rajeshwari, when can we expect the payment?";

test('a brand only promising the payment needs no reply', () => {
  assert.equal(paymentPromiseOnly(raj), true);
  assert.equal(noReplyNeeded(raj), true);
});

test('a question, a paid claim or proof is never only a promise', () => {
  assert.equal(paymentPromiseOnly('The payment will be processed this week. Could you resend the invoice?'), false);
  assert.equal(paymentPromiseOnly('We have paid the invoice, the payment was sent today. Screenshot attached.'), false);
  assert.equal(paymentPromiseOnly('The payment will be completed this week. Can you confirm the bank details?'), false);
  assert.equal(paymentPromiseOnly('Thanks for the cut, looks great!'), false);
});
