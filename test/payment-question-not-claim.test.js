// Bug hunter Dec 7: test bank elevenlabs-already-paid-no-invoice-dec6 stayed "not fixed yet" after ceeb875. Yulia asked
// "could you please clarify whether you're requesting payment for our previous collaboration or for whitelisting?" and
// added "the previous collaboration has already been paid for". applyTextGuards turned any brand_reply containing "has
// already been paid" into payment_confirmed, so a question about what WE are asking for went down the payment path
// (sibling thank-you or receipt ask) instead of reaching Harsh as a question to answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTextGuards, isPaymentQuestion } from '../lib/inbox.js';

const yulia = "Hi team!\n\nCould you please clarify whether you're requesting payment for our previous\ncollaboration with ElevenLabs or for whitelisting?\n\nAccording to my records, the previous collaboration has already been paid\nfor. If you haven't received the payment, please let me know so we can\ndouble-check this with our finance team.";

test('a brand asking which payment we are requesting stays a brand_reply that needs an answer', () => {
  for (const event of ['brand_reply', 'payment_confirmed']) {
    const x = { from_role: 'brand', event, needs_reply: false };
    applyTextGuards(x, { from: 'yulia@kudosnarratives.com', text: yulia, attachments: [] });
    assert.equal(x.event, 'brand_reply');
    assert.equal(x.needs_reply, true);
  }
});

test('a plain payment claim is still a payment claim', () => {
  const x = { from_role: 'brand', event: 'brand_reply' };
  applyTextGuards(x, { from: 'victoria@mediacube.io', text: 'Hi team,\n\nWe have already paid the 50% advance for this collaboration. Please let us know if you need anything else.\n\nBest regards,\nVictoria', attachments: [] });
  assert.equal(x.event, 'payment_confirmed');
  assert.equal(isPaymentQuestion('The payment was sent today, could you confirm once you receive it?'), false);
});
