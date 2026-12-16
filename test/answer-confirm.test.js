// Harsh, Dec 17: a WhatsApp message becomes the answer to a brand's question only when he swipes onto it or names the
// brand; anything else (Tripo's unrelated link, "Hi", a question to the PM) is checked with him first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { answerIsSure } from '../api/whatsapp.js';

const ask = { meta: 'info-ask', at: '2026-12-14T10:00:00.000Z', infoAsk: { brand: 'Squarespace', need: 'whether Duncan can log in to Forma' } };
test('answer confirm: swipe-reply or the brand named is sure', () => {
  assert.equal(answerIsSure(ask, { meta: 'info-ask' }, 'yes he can'), true);
  assert.equal(answerIsSure(ask, null, 'squarespace: he logged in fine'), true);
});
test('answer confirm: the past mistakes are checked first', () => {
  assert.equal(answerIsSure(ask, null, "Do you know everything about what's going on in the agency ?"), false);
  assert.equal(answerIsSure(ask, null, 'https://higgsfield.ai/brief/123'), false);
  assert.equal(answerIsSure(ask, null, 'we can do the weekend'), false);
  assert.equal(answerIsSure(ask, null, '', { filename: 'brief.pdf' }), false);
});
