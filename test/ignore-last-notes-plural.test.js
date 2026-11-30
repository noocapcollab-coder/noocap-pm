import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft } from '../lib/outbox.js';

// Bug hunter, Nov 30: PM LESSONS "Never send emails walking back internal workflows unasked" (Draft rejected, no code
// guard yet). Its Never line is "'please ignore our last notes' emails", but IGNORE_LAST only knew the singular
// email/message/note/reply, so "Please ignore our last notes" and "a correction to our earlier emails" passed checkDraft.
const wrap = (s) => `Hi May,\n\n${s}\n\nBest,\nLindsay's Team`;
const held = (s) => checkDraft({ body: wrap(s), creator: 'Lindsay' }).issues.some((x) => /ignore or disregard|walks back/.test(x));

test('asking the brand to ignore our last notes (plural) is held for Harsh', () => {
  assert.ok(held('Please ignore our last notes about the hook.'));
  assert.ok(held('Kindly disregard the previous messages on the edit.'));
  assert.ok(held('A quick correction to our earlier email: our editor will handle the captions internally.'));
});

test('ordinary wording is not held', () => {
  assert.ok(!held('Thanks for the notes, we have worked them into the script.'));
  assert.ok(!held('Our last email had the link to the cut.'));
});
