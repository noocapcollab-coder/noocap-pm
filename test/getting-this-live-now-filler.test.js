import test from 'node:test';
import assert from 'node:assert/strict';
import { hasUngivenFiller, needsFillerRewrite } from '../lib/outbox.js';

// Test bank, Nov 29 13:56 UTC: capcut-chris-publish-asap-nov19 was BROKEN again. The writer promised "getting this live
// now" instead of giving a posting time or asking Harsh. FILLER only knew "getting it posted/live", so "this", "that"
// or "the video", and a sentence with no subject, slipped past the hold.
test('"getting this live now" in any wording is a filler promise (capcut-chris-publish-asap-nov19, Nov 29)', () => {
  for (const s of [
    "We're getting this live now.",
    'We are getting this live now and will share the link.',
    'Thanks Mia, getting this live now.',
    'Getting this live now, thanks for your patience.',
    "We're getting the video live now.",
    'Chris is getting this live now.',
    "We're getting this up now.",
    'Chris will get the reel posted today.',
  ]) {
    assert.ok(hasUngivenFiller(s), s);
    assert.ok(needsFillerRewrite(s), s);
  }
});

test('questions and plain statements about getting it live are not filler', () => {
  for (const s of [
    'Could you confirm we can get this live today?',
    'The video is live now: https://x.com/1',
    'Thanks for getting this over to us.',
    'We are getting this right.',
  ]) assert.ok(!hasUngivenFiller(s), s);
});
