// Bug hunter Dec 8: PM LESSONS 'A question inside a change-notes email still reaches Harsh' had no code guard.
// Dreamina x Chris, Dec 7 16:18 UTC: Kepan's email asked to publish right away AND to book all of Chris's free slots
// through Jan 31 and how many videos he can do. The reader said video_feedback with no needs_our_info, so the fixed
// changes ack went out and Harsh was never asked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTextGuards, harshQuestionIn } from '../lib/inbox.js';

const kepan = "Hi team,\n\nPlease move the Dreamina logo to the top left and use the updated tracking link, then publish right away.\n\nAlso, we would like to book all of Chris's free slots through January 31. How many videos can he do in that time?\n\nBest,\nKepan";

test('a slots / how-many-videos question in video notes reaches Harsh (Dreamina x Chris, Dec 7)', () => {
  const x = applyTextGuards({ from_role: 'brand', event: 'video_feedback', feedback: 'Move the logo top left, use the updated tracking link', needs_reply: false, needs_our_info: false }, { text: kepan });
  assert.equal(x.event, 'video_feedback');
  assert.equal(x.needs_our_info, true);
  assert.equal(x.needs_reply, true);
  assert.match(x.info_needed, /slots|how many videos/i);
});

test('a script-notes email asking our rate for more videos needs Harsh too', () => {
  const x = applyTextGuards({ from_role: 'brand', event: 'script_changes', feedback: 'Shorten the intro', needs_our_info: false }, { text: 'Please shorten the intro to 3 seconds. Could you also share your rate for two more videos in January?' });
  assert.equal(x.needs_our_info, true);
});

test('plain edit questions stay with the editor', () => {
  assert.equal(harshQuestionIn('Could you make the captions bigger? Can the music be a bit quieter?'), '');
  assert.equal(harshQuestionIn('Can you fix the frame rate in the last scene?'), '');
  assert.equal(harshQuestionIn('Please remove the second B-roll clip and keep the rest.'), '');
  const x = applyTextGuards({ from_role: 'brand', event: 'video_feedback', feedback: 'Bigger captions, quieter music', needs_our_info: false }, { text: 'Could you make the captions bigger? Can the music be a bit quieter?' });
  assert.equal(x.needs_our_info, false);
});

test('the creator side writing about slots is left alone', () => {
  const x = applyTextGuards({ from_role: 'creator', event: 'video_feedback', feedback: 'Tweak the hook', needs_our_info: false }, { text: 'Can we book my free slots through January for this brand?' });
  assert.equal(x.needs_our_info, false);
});
