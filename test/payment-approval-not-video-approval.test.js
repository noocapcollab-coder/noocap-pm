// Bug hunter Dec 16 night (ChatGPT x Duncan, BD-19): Delton's "everything is approved for payment in this week's run"
// became a video approval, the brand got "Thanks for approving the video!" and the August card went from 12- Posted
// back to 10- To Post. The system check fixed the text reading (d828d5e9, test/payment-approval-not-video.test.js).
// These two guards close what was left: a reader that says video_feedback + approved on its own, and the card move.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTextGuards, wouldMoveBack } from '../lib/inbox.js';

const delton = "Hi there,\n\nIt looks like everything is approved for payment in this week's run.\n\nThanks for letting me know it is all set up now.\n\nThanks!\n\nDelton Alves\n\nInvoicing Specialist";

test('a video_feedback approval read from a payment-run email goes back to brand_reply with no fixed reply', () => {
  const x = applyTextGuards({ from_role: 'brand', event: 'video_feedback', video_approved: true, template: 'video_approved_ack', needs_reply: false }, { text: delton });
  assert.equal(x.event, 'brand_reply');
  assert.equal(x.video_approved, false);
  assert.equal(x.template, null);
});

test('a real approval with a payment line in it stays an approval', () => {
  const x = applyTextGuards({ from_role: 'brand', event: 'video_feedback', video_approved: true, template: 'video_approved_ack' }, { text: 'The video is approved, please post it tomorrow. Your invoice is also approved for payment.' });
  assert.equal(x.event, 'video_feedback');
  assert.equal(x.video_approved, true);
});

test('an approval never moves a card back from 12- Posted (or Ready, Archived) to 10- To Post', () => {
  assert.equal(wouldMoveBack('12- Posted', 10), true);
  assert.equal(wouldMoveBack('11- Ready', 10), true);
  assert.equal(wouldMoveBack('Archived', 10), true);
  assert.equal(wouldMoveBack('9- Approval Brand/Creator', 10), false);
  assert.equal(wouldMoveBack('6.5- Ready to Edit', 10), false);
  assert.equal(wouldMoveBack('', 10), false);
});
