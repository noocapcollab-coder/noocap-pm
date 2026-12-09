import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pointsToFeedback, feedbackPointerSplit } from '../lib/verify.js';

// Fotor x Chris, Dec 9: "Hi please kindly check the feedback here: <Google Doc>" on our cut was read as a plain reply
test('an email pointing at notes is feedback', () => {
  assert.equal(pointsToFeedback('Hi please kindly check the feedback here:https://docs.google.com/document/d/14pqc0S6/edit'), true);
  assert.equal(pointsToFeedback('Hi, our comments are below:\n1. Shorten the hook\n2. Drop the price'), true);
  assert.equal(pointsToFeedback('Revision notes attached.'), true);
});

test('approvals, "feedback coming soon" and small talk are not', () => {
  assert.equal(pointsToFeedback('Looks great, approved! Thanks for the changes.'), false);
  assert.equal(pointsToFeedback("We'll share our feedback soon, the team is still reviewing."), false);
  assert.equal(pointsToFeedback('Thanks for sending this over!'), false);
  assert.equal(pointsToFeedback('Feedback will follow tomorrow: https://docs.google.com/x'), false);
});

test('a reader split between brand_reply and notes is settled by what we sent last', () => {
  const t = 'please check the feedback here: https://docs.google.com/document/d/x';
  assert.equal(feedbackPointerSplit({ event: 'brand_reply' }, { agree: false, rightEvent: 'video_feedback' }, 'cut', t), 'video_feedback');
  assert.equal(feedbackPointerSplit({ event: 'video_feedback' }, { agree: false, rightEvent: 'brand_reply' }, 'cut', t), 'video_feedback');
  assert.equal(feedbackPointerSplit({ event: 'script_changes' }, { agree: false, rightEvent: 'brand_reply' }, 'script', t), 'script_changes');
  assert.equal(feedbackPointerSplit({ event: 'brand_reply' }, { agree: false, rightEvent: 'script_changes' }, 'cut', t), null);
  assert.equal(feedbackPointerSplit({ event: 'brand_reply' }, { agree: false, rightEvent: 'video_feedback', wrongDeal: true }, 'cut', t), null);
});

test('the inbox routes pointed-at notes by the last thing sent, before the second read', () => {
  const src = readFileSync(new URL('../lib/inbox.js', import.meta.url), 'utf8');
  assert.match(src, /x\.event = kind === 'cut' \? 'video_feedback' : 'script_changes'/);
  assert.match(src, /V\.feedbackPointerSplit\(x, v, V\.lastSentKind\(convo\), latestText\(email\.text \|\| ''\)\)/);
  assert.ok(src.indexOf("x.event = kind === 'cut' ? 'video_feedback'") < src.indexOf('const held = await secondReadGate({ email, x, deal, who, usage, cost })'));
});
