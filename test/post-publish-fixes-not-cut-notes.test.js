// System check Dec 20 morning, Luma AI x Lindsay and x Chris: Upendra wrote that the Reel was published without the
// @lumalabsai tag, the Story and the bio link, and asked for links, screenshots and the ad code. The reader picked
// video_feedback, so a "revised cut within 1 to 2 working days" ack was drafted for both; only the send check held them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyTextGuards, alreadyLiveNote } from '../lib/inbox.js';

const upendra = "Hey Lindsay Team,\n\nWe just noticed that Lindsay has published the Reel. However, @lumalabsai hasn't been tagged in the Reel, the Story hasn't been published yet, and the bio link hasn't been added to his profile.\n\nCould you please ask him to fix these pending items and share the Reel, Story link, 30 days Ad Code along with screenshots once everything is live and correctly updated?\n\nBest,\nUpendra Singh";

test('a fix list on a published reel is not cut notes', () => {
  assert.equal(alreadyLiveNote(upendra), true);
  const x = { event: 'video_feedback', video_approved: false, feedback: 'tag missing, story not posted', template: 'video_changes_ack', from_role: 'brand' };
  applyTextGuards(x, { text: upendra });
  assert.equal(x.event, 'brand_reply');
  assert.equal(x.feedback, null);
  assert.equal(x.template, null);
  assert.equal(x.needs_reply, true);
});

test('real cut notes and future publishing are left alone', () => {
  assert.equal(alreadyLiveNote('Please let us know once you have published the reel.'), false);
  assert.equal(alreadyLiveNote('Have you published the reel yet?'), false);
  const x = { event: 'video_feedback', video_approved: false, feedback: 'trim the intro', template: 'video_changes_ack', from_role: 'brand' };
  applyTextGuards(x, { text: 'Thanks for the cut! Could you trim the intro to 3 seconds and make the logo bigger at 0:12?' });
  assert.equal(x.event, 'video_feedback');
  assert.equal(x.template, 'video_changes_ack');
});
