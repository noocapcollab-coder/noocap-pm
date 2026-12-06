// Bug hunter, Dec 6. The nightly test bank at 21:40 UTC Dec 5 marked holo-valeri-when-seen-nov24 BROKEN (it failed twice):
// Milda asked when the unauthorized ads were seen, and the writer answered "I am checking our records for those ad
// sightings and will share the details with you once I have confirmed them." FILLER knew "checking with/on ... and will
// share" and "will share ... as soon as I have", but not "checking <our records> ... and will share" nor "once I have
// confirmed", so a promise of an answer only Harsh has passed checkDraft (rule 4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, autoHoldReason, hasUngivenFiller } from '../lib/outbox.js';

const wrap = (who, s) => `Hi ${who},\n\n${s}\n\nBest,\nValeri's Team`;

test('"checking our records and will share the details once confirmed" is a filler promise', () => {
  for (const line of [
    'I am checking our records for those ad sightings and will share the details with you once I have confirmed them.',
    "We're checking our logs and will send the dates over.",
    'I am looking into the exact dates and will share them once we have verified them.',
    'We will share the details once we have confirmed them.',
  ]) {
    assert.ok(hasUngivenFiller(wrap('Milda', line)), line);
    assert.ok(checkDraft({ body: wrap('Milda', line) }).issues.some((i) => /promises to send/.test(i)), line);
    assert.ok(autoHoldReason({ body: wrap('Milda', line), why: 'Reply', creator: 'Valeri' }), line);
  }
});

test('a next step that waits on the brand, a question and a plain answer stay allowed', () => {
  for (const line of [
    'Once we have your billing details, we will send the invoice.',
    'We will send the invoice once we have your billing details.',
    'Could you share when you first noticed the ads?',
    'The ads were first spotted on our side in late October.',
  ]) assert.ok(!hasUngivenFiller(wrap('Milda', line)), line);
});
