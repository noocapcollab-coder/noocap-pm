import test from 'node:test';
import assert from 'node:assert/strict';
import { threadOwnerWins } from '../lib/inbox.js';

// System check Dec 19: the Tripo 3D receipt in the Tripo thread landed on Higgsfield.AI x Lindsay (same agency domain).
const text = "Hi Team,\n\nThank you so much for your patience!\n\nThe payment is now complete, and I have attached the payment receipt to\nthis email.\n\nIt was truly great working with you and Lindsay on this campaign!\n\nBest regards,\nRajeshwari Sardar";
const email = { from: 'rajeshwari@jeevmedia.net', subject: 'Re: Brand Sponsorship Offer', threadId: '1a0cd26832d935c4', text };
const deals = [
  { brand: 'Higgsfield.AI', creator: 'Lindsay', stage: 'Posted', threadId: '1a0d8dec927a0381' },
  { brand: 'Tripo 3D', creator: 'Lindsay', stage: 'Invoiced', threadId: '1a0cd26832d935c4' },
];
test('an email on a deal\'s own thread that never names the picked deal goes to the thread\'s deal', () => {
  const x = threadOwnerWins({ deal_number: 1, event: 'payment_confirmed' }, email, deals);
  assert.equal(x.deal_number, 2);
});
test('an email that names the other brand keeps the reader\'s pick', () => {
  const e2 = { ...email, text: 'Hi Team, the Higgsfield campaign payment is complete, receipt attached.' };
  assert.equal(threadOwnerWins({ deal_number: 1 }, e2, deals).deal_number, 1);
});
test('a pick already on the thread is kept', () => {
  assert.equal(threadOwnerWins({ deal_number: 2 }, email, deals).deal_number, 2);
});
