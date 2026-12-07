import test from 'node:test';
import assert from 'node:assert/strict';
import { answersTerms } from '../lib/inbox.js';

// Harsh, Dec 7 (Runway AI x Chris): a status update that also answers our exclusivity question is not a plain "we'll wait"
test('a contract answer is spotted in a status update', () => {
  assert.ok(answersTerms('Sorry for the delay - concept is still with the client. To answer your question on exclusivity - there is no exclusivity on this campaign in the insertion order'));
  assert.ok(answersTerms('Usage rights are 30 days and payment terms are Net 45.'));
  assert.ok(!answersTerms('The script is with our client for review, we will get back to you soon.'));
});
