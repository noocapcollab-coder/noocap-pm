// Dreamina x Chris, Dec 4 02:51 UTC: the brand chased the draft for its campaign deadline ("the video must be ready for
// review and feedback before publishing"). The reader set posting_hold, so #pm got a 📅 "posting waits for the brand"
// FYI beside the 🙋 ask for one email (rule 11), the deal took a Posting Hold that wakes the heartbeat's "any news on
// timing?" check-in, and the card a "Don't post yet" note. Rule 36: only a real pause is a hold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewGateOnly, applyTextGuards } from '../lib/inbox.js';

test('"ready for review before publishing" is the review step, not a posting hold', () => {
  assert.equal(reviewGateOnly('campaign deadline approaching—video must be ready for review and feedback before publishing'), true);
  assert.equal(reviewGateOnly('our approval of the draft before posting'), true);
  assert.equal(reviewGateOnly('draft must be submitted for review first'), true);
});

test('a real posting hold still counts', () => {
  assert.equal(reviewGateOnly('the launch date may move, wait for our go-ahead'), false);
  assert.equal(reviewGateOnly('launch delayed to January'), false);
  assert.equal(reviewGateOnly('approval before posting', "Please don't publish the video without checking with me first."), false);
  assert.equal(reviewGateOnly(''), false);
});

test('applyTextGuards drops a review-step posting hold', () => {
  const x = { event: 'brand_reply', from_role: 'brand', on_hold: false, posting_hold: 'campaign deadline approaching—video must be ready for review and feedback before publishing' };
  const email = { text: 'Hi team, any update on the draft video? Our campaign deadline is approaching, so we need it ready for review and feedback before publishing. Please send it as soon as possible.' };
  applyTextGuards(x, email);
  assert.equal(x.posting_hold, null);
});
