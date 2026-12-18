// System check Dec 18 morning, Atoms x Lindsay: May wrote "thanks for getting the video live! Could you replace the first
// line of the description ... No changes to the video itself are needed." The reader picked the video_approved_ack, so a
// "Thanks for approving the video! We'll get it posted" draft was made and only the send check held it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyTextGuards, alreadyLiveNote } from '../lib/inbox.js';

const may = "Hi Lindsay and team, thanks for getting the video live! Could you\nreplace the first line of the description with the text below so it\nincludes both parts of the Christmas campaign? No changes to the video\nitself are needed.\n\nTry Atoms: https://tinyurl.com/2clm6tgh | Claim daily gifts in the\nChristmas Countdown House through Dec 24.\n\nThanks, May";

test('a post-publish description ask is not a video approval', () => {
  const x = { event: 'video_feedback', video_approved: true, template: 'video_approved_ack', from_role: 'brand' };
  applyTextGuards(x, { text: may });
  assert.equal(x.video_approved, false);
  assert.equal(x.event, 'brand_reply');
  assert.equal(x.template, null);
});

test('a brand-reply with the approval template is cleared too', () => {
  const x = { event: 'brand_reply', template: 'video_approved_ack', from_role: 'brand' };
  applyTextGuards(x, { text: may });
  assert.equal(x.template, null);
});

test('a future "once it is live" or a real approval is left alone', () => {
  assert.equal(alreadyLiveNote('Looks great, please post it and send the link once the video is live.'), false);
  assert.equal(alreadyLiveNote('Can you get it live today?'), false);
  const x = { event: 'video_feedback', video_approved: true, template: 'video_approved_ack', from_role: 'brand' };
  applyTextGuards(x, { text: 'The video is approved! Please post it today and send us the link once it is live.' });
  assert.equal(x.video_approved, true);
});
