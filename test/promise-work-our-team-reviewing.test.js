// Bug hunter Dec 2 (17:00 UTC): the 13:47 UTC test bank run scored capcut-chris-corrected-invoice-promise-dec1 broken on
// "Our team is reviewing the contract and invoice details so we can update them to match consistently." PROMISE_WORK
// only knew a 'we' subject followed by 'and send', so 'our team is reviewing ... so we can update' passed checkDraft and
// promised a corrected invoice nobody on our side agreed to (rules 4, 6, 86).
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, promisesWork } from '../lib/outbox.js';

const draft = "Hi Mia,\n\nOur team is reviewing the contract and invoice details so we can update them to match consistently.\n\nBest,\nChris's Team";

test("'our team is reviewing ... so we can update them' is held", () => {
  assert.ok(promisesWork(draft));
  assert.ok(checkDraft({ body: draft, creator: 'Chris' }).issues.length);
});

test("'our team will update the invoice' and 'we are reviewing ... to align them' are held", () => {
  assert.ok(promisesWork('Our team will update the invoice so it matches the contract.'));
  assert.ok(promisesWork("We're reviewing both documents to align them."));
  assert.ok(promisesWork('The team is looking into the invoice and contract so that we can correct them.'));
});

test('a plain review that promises no change stays allowed', () => {
  assert.equal(promisesWork('Our team is reviewing the cut now.'), false);
  assert.equal(promisesWork('Could our team update the invoice to match?'), false);
  assert.equal(promisesWork('Please update the contract so it matches the invoice.'), false);
});
