import test from 'node:test';
import assert from 'node:assert/strict';
import { inquiryBrandEmail } from '../lib/inbox.js';

// Quackle x Chris BD-122, Dec 24: Chris's team replied to the brand with noocapcollab copied; the email was read as a rate
// inquiry and openInquiry took the sender (our side) as the brand, so the Inbound deal had no Brand Email and the
// WhatsApp rate ask named our own address as the brand.
test('an inquiry our side wrote takes the brand from To/Cc, never our own address', () => {
  const email = { from: 'Chris Cordero <collab@chriscordero.net>', to: 'Alina <alina.grebenkina@gmail.com>', cc: 'noocapcollab@gmail.com', text: "Thanks Alina, what's your budget for the bio link placement?" };
  assert.equal(inquiryBrandEmail(email), 'alina.grebenkina@gmail.com');
});
test('noocapcollab writing is never the brand either', () => {
  const email = { from: 'NOOCAP <noocapcollab@gmail.com>', to: 'partnerships@quackle.ai', cc: '' };
  assert.equal(inquiryBrandEmail(email), 'partnerships@quackle.ai');
});
test("a brand's own inquiry keeps the brand's address", () => {
  const email = { from: 'Alina <alina.grebenkina@gmail.com>', to: 'collab@chriscordero.net', cc: 'noocapcollab@gmail.com' };
  assert.equal(inquiryBrandEmail(email), 'alina.grebenkina@gmail.com');
});
test('no outside address at all gives nothing rather than our own', () => {
  const email = { from: 'collab@chriscordero.net', to: 'noocapcollab@gmail.com', cc: '' };
  assert.equal(inquiryBrandEmail(email), '');
});
