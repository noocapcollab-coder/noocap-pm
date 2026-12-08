// Test bank capcut-chris-publish-asap-nov19 failed again in the Dec 8 nightly run (21:43 UTC, commit e129c57) with
// "Hi Mia, We are on it and getting everything sorted out right now. Best, Chris's Team" for Mia's "please publish it as
// soon as possible". FILLER knew "we're on it" but not "we are on it", and had no shape for "getting everything sorted
// out", so checkDraft passed a reply that answers nothing and promises action with no time (rules 4, 77). Bug hunter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft } from '../lib/outbox.js';

const wrap = (s) => `Hi Mia,\n\n${s}\n\nBest,\nChris's Team`;

test('"we are on it" and "getting everything sorted out" are filler (capcut-chris-publish-asap-nov19)', () => {
  for (const line of [
    'We are on it and getting everything sorted out right now.',
    'We are on it.',
    "I'm on it and will update you.",
    "We're getting everything sorted out.",
    'We are sorting everything out now.',
    'Our team is getting things sorted on our end.',
    'Chris is getting it all sorted out.',
  ]) assert.ok(checkDraft({ body: wrap(line) }).issues.some((i) => /promises to send/.test(i)), line);
});

test('plain facts and questions that mention sorting stay allowed', () => {
  for (const line of [
    'The hashtags are sorted: #capcut #ai.',
    'Is everything sorted on your side for the posting date?',
    'Here is the live link: https://instagram.com/p/abc',
    'We sorted the clips by date in the folder you shared.',
  ]) assert.ok(!checkDraft({ body: wrap(line) }).issues.some((i) => /promises to send/.test(i)), line);
});
