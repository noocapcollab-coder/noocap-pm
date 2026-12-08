// Riverside x Duncan, Dec 7 15:10 UTC: Jackie's "Looks great! When can we go live?" was filed as a brand_reply with the
// billing_on_approval fixed reply. The deal went to Approved and the "thanks for approving the video" email went out, but
// only the video_feedback branch moves the EDIT TRACKER row, so the row stayed With Brand and the editor never got the
// To Post alert (PM LESSONS "A brand approving the cut moves the tracker row to To Post", seen 4 times). Bug hunter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { approvalTemplate } from '../lib/inbox.js';

test('a brand_reply with a video-approval fixed reply counts as a video approval', () => {
  assert.equal(approvalTemplate({ event: 'brand_reply', from_role: 'brand', template: 'billing_on_approval' }), true);
  assert.equal(approvalTemplate({ event: 'brand_reply', from_role: 'brand', template: 'video_approved_ack' }), true);
});

test('other fixed replies, other events and our own emails are not', () => {
  assert.equal(approvalTemplate({ event: 'brand_reply', from_role: 'brand', template: 'script_approved_ack' }), false);
  assert.equal(approvalTemplate({ event: 'brand_reply', from_role: 'brand', template: 'client_review_ack' }), false);
  assert.equal(approvalTemplate({ event: 'brand_reply', from_role: 'brand', template: null }), false);
  assert.equal(approvalTemplate({ event: 'script_approved', from_role: 'brand', template: 'billing_on_approval' }), false);
  assert.equal(approvalTemplate({ event: 'brand_reply', from_role: 'creator', template: 'billing_on_approval' }), false);
  assert.equal(approvalTemplate({ event: 'brand_reply', from_role: 'noocap', template: 'video_approved_ack' }), false);
  assert.equal(approvalTemplate(), false);
});

test('the inbox handler sends such an email through approveVideoToo', () => {
  const src = readFileSync(new URL('../lib/inbox.js', import.meta.url), 'utf8');
  assert.match(src, /if \(\(x\.also_video_approved \|\| \(fromBrand && approvalTemplate\(x\)\)\) && x\.event !== 'video_feedback'\) \{\s*\n\s*try \{ const r = await approveVideoToo\(deal\)/);
});
