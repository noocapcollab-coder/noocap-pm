// System check Dec 2 night: Pratham asked "There must be a message where we share the email for them to give us access
// to the tool" twice (12:46 and 12:47 UTC) and both times got the HoneyBook draft card back instead of an answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { asksForOurDraft } from '../api/whatsapp.js';

test('a question that mentions an email is not a request to see our draft', () => {
  assert.equal(asksForOurDraft('There must be a message where we share the email for them to give us access to the tool'), false);
  assert.equal(asksForOurDraft('Whats the email account we used to give access for the brand deals tool for lindsay?'), false);
  assert.equal(asksForOurDraft('Where is the email address for HoneyBook?'), false);
});

test('asking to see our draft still shows it', () => {
  assert.equal(asksForOurDraft("What's the email you drafted?"), true);
  assert.equal(asksForOurDraft('show me the mail'), true);
  assert.equal(asksForOurDraft("what's the reply you're sending?"), true);
});
