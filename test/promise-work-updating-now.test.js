// Bug hunter Dec 18 (night): the 18:06 UTC test bank scored capcut-chris-corrected-invoice-promise-dec1 BROKEN again on
// "We are updating the contract and invoice details to ensure they match exactly." A present-tense claim that our side
// is already changing a document only Harsh can settle got past every PROMISE_WORK shape, which only knew "we are
// working on / preparing ... the invoice" and "we will update ... the invoice" (rules 4, 6, 86).
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, promisesWork } from '../lib/outbox.js';

const draft = "Hi Mia,\n\nWe are updating the contract and invoice details to ensure they match exactly.\n\nBest,\nChris's Team";

test('"we are updating the contract and invoice" is held as a work promise', () => {
  assert.ok(promisesWork(draft));
  assert.ok(checkDraft({ body: draft, creator: 'Chris' }).issues.length);
  assert.ok(promisesWork("We're correcting the invoice now so it matches the contract."));
  assert.ok(promisesWork('Our team is revising the agreement to match the invoice.'));
});

test('questions and the brand\'s own updates stay allowed', () => {
  assert.equal(promisesWork('Are you updating the contract on your side, or should the invoice change?'), false);
  assert.equal(promisesWork('Thanks for updating the contract, the invoice already matches it.'), false);
});
