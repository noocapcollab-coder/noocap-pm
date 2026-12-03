// Bug hunter Dec 3 (Weglot x Lindsay): Faved's "your invoice was received and will be paid out within 30 business
// days" needs no reply, yet the missed-ask safety net read the word "invoice" as a billing question and posted a
// 🔎 "the brand's email has something I didn't act on" alert to #pm and kept the email unread for Harsh.
// A sentence that only says the invoice is received or scheduled to be paid is not an ask.
import test from 'node:test';
import assert from 'node:assert/strict';
import { missedAsks } from '../lib/inbox.js';

const x = { from_role: 'brand', event: 'brand_reply' };

test('an invoice that is received and scheduled for payout is not a missed billing ask', () => {
  const t = 'Hi Automate AI Consulting, we have received your invoice for Weglot. It will be paid out within 30 business days. Thanks for being part of Faved!';
  assert.deepEqual(missedAsks(t, x, 'No reply needed'), []);
});

test('a real billing ask still reaches Harsh', () => {
  assert.deepEqual(missedAsks('Could you send us the invoice for the reel?', x, 'No reply needed'), ['asked about billing, an invoice or payment details']);
  assert.deepEqual(missedAsks('Please upload the invoice on the deal link so we can process the payment.', x, 'No reply needed'), ['asked about billing, an invoice or payment details']);
});

test('a scheduled payout next to a real ask still counts the ask', () => {
  const t = 'Your first invoice will be paid out within 30 business days. Please also send the invoice for the second video.';
  assert.deepEqual(missedAsks(t, x, 'No reply needed'), ['asked about billing, an invoice or payment details']);
});
