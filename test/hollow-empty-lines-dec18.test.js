import { test } from 'node:test';
import assert from 'node:assert/strict';

// System check Dec 18 afternoon: drafts that only thank the brand were scored BROKEN in the test bank
// (luma-lindsay-invoice-forwarded-nov28, atoms-lindsay-thanks-revised-not-ready-dec14); production holds them as hollow.
test('hollowReply: "that sounds great" and "we will be in touch" drafts say nothing', async () => {
  const { hollowReply } = await import('../lib/unanswered.js');
  assert.equal(hollowReply("Hi Upendra,<br /><br />That sounds great, and thanks for the update on the payment processing. We appreciate the partnership and look forward to working together again.<br /><br />Best,<br />Lindsay's Team"), true);
  assert.equal(hollowReply("Hi May,<br /><br />Glad to hear the updates look good. We are moving forward with the next steps and will be in touch soon.<br /><br />Best,<br />Lindsay's Team"), true);
  // real content that starts the same way is still content
  assert.equal(hollowReply("Hi May,<br /><br />That sounds great, we'll send the revised cut on Friday.<br /><br />Best,<br />Lindsay's Team"), false);
  assert.equal(hollowReply("Hi May,<br /><br />We are moving forward with filming on December 20.<br /><br />Best,<br />Lindsay's Team"), false);
  assert.equal(hollowReply("Hi May,<br /><br />We'll be in touch with the live link once it is posted on December 22.<br /><br />Best,<br />Lindsay's Team"), false);
});
