import test from 'node:test';
import assert from 'node:assert/strict';
import { dropApprovalWaitFlags } from '../lib/outbox.js';

const why = "No reply for 4 days at Submitted (waiting for the brand's feedback on the cut) (follow-up 1, until they answer). Harsh's rule: once a video is sent for approval, we follow up every 3 days until the brand approves it";

test('a cut follow-up is not held because the brand said it is with their team (Luma AI x Chris, Dec 16)', () => {
  const p = ["No follow-up to the brand while we owe the next cut or script or while we wait for them when they said they are reviewing it and will share with their team (Upendra said on Dec 12: 'I'll share it with our team for review and approval.')"];
  assert.deepEqual(dropApprovalWaitFlags(p, 'Follow-up', why), []);
});

test('other findings still hold the follow-up', () => {
  const p = ['The email says the video was sent on Dec 10 but it went on Dec 12'];
  assert.deepEqual(dropApprovalWaitFlags(p, 'Follow-up', why), p);
});

test('only follow-ups under the chase rule are touched', () => {
  const p = ['No follow-up while they share it with their team'];
  assert.deepEqual(dropApprovalWaitFlags(p, 'Follow-up', 'No reply for 4 days at Negotiating'), p);
  assert.deepEqual(dropApprovalWaitFlags(p, 'Reply', why), p);
});
