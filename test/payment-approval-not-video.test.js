// System check Dec 16 night, ChatGPT x Duncan: Delton (Viral Nation invoicing) wrote "It looks like everything is approved
// for payment in this week's run" on the invoiced deal. videoApprovalIn matched "everything is approved", the email became a
// video approval, the brand got "Thanks for approving the video! We'll get it posted", and reader 2's "payment is approved
// for this week's payment run" was waved through as a label-only disagreement.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { videoApprovalIn } from '../lib/inbox.js';
import { labelOnlyApproval } from '../lib/verify.js';

const delton = "Hi there,\n\nIt looks like everything is approved for payment in this week's run.\n\nThanks for letting me know it is all set up now.\n\nThanks!\n\nDelton Alves";

test('an invoice or payment approved by accounts payable is not a video approval', () => {
  assert.equal(videoApprovalIn(delton), false);
  assert.equal(videoApprovalIn('Your invoice has been approved and will be paid on Friday.'), false);
  assert.equal(videoApprovalIn('Payment is approved for processing next week.'), false);
});

test('real video approvals still count, also next to a payment line', () => {
  assert.equal(videoApprovalIn('Everything is approved, please go ahead and post it.'), true);
  assert.equal(videoApprovalIn('The video is approved! Payment will follow once it is live.'), true);
  assert.equal(videoApprovalIn('We approved the cut. The invoice is approved for payment too.'), true);
});

test("reader 2 saying the payment was approved is a real disagreement, not a label quibble", () => {
  const x = { event: 'video_feedback', video_approved: true };
  const v = { rightEvent: 'brand_reply', agree: false, reason: "The email from Delton Alves states that payment is approved for this week's payment run, which according to the rulebook (\"approved for payment\" means NOT paid) is an invoice update / brand reply rather than a video feedback event or payment confirmation." };
  assert.equal(labelOnlyApproval(x, v), false);
  assert.equal(labelOnlyApproval(x, { rightEvent: 'brand_reply', reason: 'The brand approved the video; it is just a brand reply label.' }), true);
});
