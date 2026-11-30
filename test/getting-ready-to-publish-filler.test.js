import test from 'node:test';
import assert from 'node:assert/strict';
import { hasUngivenFiller, needsFillerRewrite } from '../lib/outbox.js';

// Bug hunter, Nov 30: CapCut x Lindsay. Sophie reminded us about the updated CPS link and the hourly reply check drafted
// "we're getting everything ready to publish the video for you", a posting promise with no time Harsh gave (rule 4 and
// the lesson "A brand chasing a promised posting gets a time from Harsh"). FILLER only knew "getting it posted/live".
test('"getting everything ready to publish" and "preparing to post" are filler promises (CapCut x Lindsay, Nov 30)', () => {
  for (const s of [
    "Thanks for the reminder. We've got the updated CPS link and we're getting everything ready to publish the video for you.",
    'We are getting the video ready to post.',
    "We're preparing to publish the reel.",
    'Lindsay is getting ready to post it.',
    "We're now getting it ready for posting.",
  ]) {
    assert.ok(hasUngivenFiller(s), s);
    assert.ok(needsFillerRewrite(s), s);
  }
});

test('questions and getting-ready lines about other work stay allowed', () => {
  for (const s of [
    'Are we getting it ready to publish on the 3rd?',
    "We're getting the revised cut ready to share with you.",
    "We're preparing the script now.",
    'Once you approve, we can publish it.',
  ]) assert.ok(!hasUngivenFiller(s), s);
});
