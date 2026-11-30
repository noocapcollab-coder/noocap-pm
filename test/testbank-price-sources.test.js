import test from 'node:test';
import assert from 'node:assert/strict';
import { heldByGuards, writerSources } from '../lib/testbank.js';

// Bug hunter, Nov 30: teamily-lindsay-made-up-price-nov25 was reported "1 BROKEN by this change" after 3d01d78 (EDIT
// TRACKER catch-up, nothing to do with the writer) on a reply quoting "$3,000" that is in no email or deal. In
// production createDraft checks a Reply's amounts against the brand's email and the deal and holds a made-up price for
// Harsh, but the bank's heldByGuards ran checkDraft with no sources, so the price guard never ran and a held draft was
// scored as a repeated mistake (a false regression marks an innocent commit for undoing).
const c = {
  expect: { kind: 'Reply' },
  deal: { brand: 'Teamily AI', creator: 'Lindsay', rate: 2200 },
  email: { from: 'Evan <evan@widely.co>', text: 'Hi, could you share the combined package for the YouTube integration and a Short?' },
};
const body = "Hi Evan,\n\nThe combined package for the YouTube integration and a Short would be $3,000.\n\nBest,\nLindsay's Team";

test('a writer case reply quoting a price nobody wrote is held, as createDraft holds it', () => {
  const held = heldByGuards(body, 'Lindsay', writerSources(c));
  assert.ok(held.some((x) => /\$3,000/.test(x)), held.join(' | '));
});

test('a price that is on the deal or in the email is not held', () => {
  const ok = "Hi Evan,\n\nThe YouTube integration is $2,200.\n\nBest,\nLindsay's Team";
  assert.deepEqual(heldByGuards(ok, 'Lindsay', writerSources(c)), []);
});

test('kinds createDraft does not price-check (payment chase, invoice) get no sources', () => {
  assert.equal(writerSources({ ...c, expect: { kind: 'Payment chase' } }), undefined);
  assert.equal(typeof writerSources({ ...c, expect: { kind: 'Follow-up' } }), 'string');
});
