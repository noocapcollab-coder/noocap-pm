import test from 'node:test';
import assert from 'node:assert/strict';
import { approvalLead, bareCutApproval } from '../lib/inbox.js';

// Harsh, Dec 7: Polar x Valeri, "This is excellent and approved!" left POLAR - 2 at 9
test('an approval that opens the email, followed by thanks or a payment question, is the video approved', () => {
  const ushni = 'This is excellent and approved! Thanks so much for all your hard work.\n\nLet me know the best way to send over payment!\n\nBest,\n\nUshni';
  assert.ok(approvalLead(ushni));
  assert.ok(approvalLead('Hi team, it looks great and approved.'));
  assert.ok(!approvalLead('This is approved, but please swap the music.'));
  assert.ok(!approvalLead('The script is approved!'));
  assert.ok(!approvalLead('Looks good. When will it go live?'));
  const x = bareCutApproval({ from_role: 'brand', event: 'brand_reply' }, 'Posted', ushni, { cutOut: true });
  assert.equal(x.event, 'video_feedback'); assert.equal(x.video_approved, true);
  const y = bareCutApproval({ from_role: 'brand', event: 'brand_reply' }, 'Posted', ushni, { cutOut: false });
  assert.equal(y.event, 'brand_reply');
});
