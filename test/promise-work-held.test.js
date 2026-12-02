// Bug hunter, Dec 2: the 21:16 and 21:40 UTC test bank runs (Dec 1) both left capcut-chris-corrected-invoice-promise-dec1
// "not fixed yet": the writer still promised "we'll review both documents and send you a corrected invoice" (rules 4, 6,
// 86). The night check's 9fd76e9 taught only the hourly reply check's promiseOnly these shapes, so checkDraft (and the
// inbox and heartbeat drafts it guards, and the test bank) still let such a draft through. Now checkDraft holds it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft } from '../lib/outbox.js';
import { heldByGuards } from '../lib/testbank.js';

const wrap = (s) => `Hi Mia,\n\n${s}\n\nBest,\nChris's Team`;
const held = (s) => checkDraft({ body: wrap(s), creator: 'Chris' }).issues.length > 0;

test('a promise to make and send a corrected invoice is held (capcut-chris-corrected-invoice-promise-dec1)', () => {
  assert.ok(heldByGuards(wrap("Thanks for flagging this. We'll review both documents and send you a corrected invoice."), 'Chris').length > 0);
  assert.ok(held('We will send you a revised invoice.'));
  assert.ok(held("We'll send an updated W-9."));
  assert.ok(held("We're preparing the website demo and design mockups now and will share them with you."));
  assert.ok(held('We will look over the contract and then send it back.'));
});

test('plain replies, questions and deliveries stay allowed', () => {
  assert.ok(!held("Could you share your company name and billing address? We'll send the invoice once we receive them."));
  assert.ok(!held('Please find the revised invoice for $2,000 attached.'));
  assert.ok(!held("We've updated the script with your changes."));
  assert.ok(!held('Should we send you a revised invoice for the two published videos?'));
  assert.ok(!held('Thanks for approving the script, we will start filming.'));
});
