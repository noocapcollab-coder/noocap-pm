import test from 'node:test';
import assert from 'node:assert/strict';
import { postLiveAskNotSkipped, postLiveAsk } from '../lib/inbox.js';

// Bug hunter, Dec 19: the test bank read May's post-publish description ask as not_relevant (06:56 UTC); production
// skips a not_relevant read before any guard, so the ask would reach nobody.
const text = "Hi Lindsay and team, thanks for getting the video live! Could you\nreplace the first line of the description with the text below so it\nincludes both parts of the Christmas campaign? No changes to the video\nitself are needed.\n\nThanks, May";
const email = { from: 'may@atoms.dev', subject: 'Re: PAID Collaboration | Atoms', threadId: '1a18937e158b17e6', text };
const deals = [{ brand: 'Atoms', creator: 'Lindsay', stage: 'Posted', threadId: '1a18937e158b17e6' }];

test('a post-publish ask read as not_relevant on a deal thread is a brand reply that needs an answer', () => {
  const x = postLiveAskNotSkipped({ event: 'not_relevant' }, email, deals);
  assert.equal(x.event, 'brand_reply');
  assert.equal(x.needs_reply, true);
  assert.equal(x.video_approved, false);
  assert.equal(x.deal_number, 1);
});

test('no ask, no deal thread, or our own email: left alone', () => {
  assert.equal(postLiveAsk('Thanks for getting the video live, looks great!'), false);
  assert.equal(postLiveAskNotSkipped({ event: 'not_relevant' }, { ...email, text: 'Thanks for getting the video live, looks great!' }, deals).event, 'not_relevant');
  assert.equal(postLiveAskNotSkipped({ event: 'not_relevant' }, { ...email, threadId: 'other' }, deals).event, 'not_relevant');
  assert.equal(postLiveAskNotSkipped({ event: 'not_relevant', from_role: 'noocap' }, email, deals).event, 'not_relevant');
});
