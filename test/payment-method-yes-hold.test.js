// Bug hunter, Dec 6. Test bank dreamina-paypal-agreement-dec2 was BROKEN at 21:16 UTC Dec 5: Jenny asked "may I check if you
// also accept PayPal?" and the writer answered "Yes, we accept PayPal." Whether we take PayPal is Harsh's answer (lesson
// "Never tell a brand we will sign their contract on our own": say yes to no payment method), and checkDraft had no
// guard for it, so the reply could send itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, autoHoldReason } from '../lib/outbox.js';

const wrap = (s) => `Hi Jenny,\n\n${s}\n\nBest,\nChris's Team`;

test('saying yes to a payment method the brand asked about is held for Harsh', () => {
  for (const line of [
    'Yes, we accept PayPal. We will have our contracting entity and the payment agreement reviewed.',
    'We can also accept payment via PayPal.',
    'A wire transfer works for us.',
    "PayPal is fine on our side.",
    "We're happy to be paid through Wise.",
    'We can review the agreement, and we use direct bank transfer rather than PayPal.',
  ]) {
    assert.ok(checkDraft({ body: wrap(line) }).issues.some((i) => /payment method/.test(i)), line);
    assert.ok(autoHoldReason({ body: wrap(line), why: 'Reply', creator: 'Chris' }), line);
  }
});

test('payment details, a pay link and a question about the method stay allowed', () => {
  for (const line of [
    'Please find the invoice for $1,500 attached, and you can pay using this link: https://pay.example.com/x',
    'Payment details:\nPayPal: payments@example.com',
    'Do you also pay by PayPal, or only by bank transfer?',
    'Thanks for sharing your payment instructions.',
  ]) assert.ok(!checkDraft({ body: wrap(line) }).issues.some((i) => /payment method/.test(i)), line);
});
