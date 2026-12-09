// Bug hunter, Dec 9 (PM LESSONS "A brand's bare 'thank you' after our own email needs no reply", Octo Browser x Duncan,
// Dec 8): Kseniya's "Thank you for your reply." came with a "Best regards," sign-off and a job-title signature, which
// pleasantryOnly did not accept ("best regards" was not a sign-off, a title line was not a name), so the hourly reply
// check drafted "please send over the brief and we can move forward with the $2000 rate". The test bank case
// octo-bare-thanks-no-reply-dec8 also asked the writer for a Reply production would never draft.
import test from 'node:test';
import assert from 'node:assert/strict';
import { noReplyNeeded, pleasantryOnly } from '../lib/unanswered.js';
import { heartbeatSkip } from '../lib/testbank.js';

test('a bare thanks with a "Best regards" sign-off and a signature block needs no reply', () => {
  for (const t of [
    'Thank you for your reply.\n\nBest regards,\nKseniya',
    'Thank you for your reply.\n\nBest regards,\nKseniya Tarasevich\nPartnerships Manager | Octo Browser\nocto browser.net',
    'Hi,\n\nThank you for your reply.\n\nSincerely,\nKseniya Tarasevich\nInfluencer Marketing Manager\nOcto Browser',
    'Thanks a lot!\n\nBest,\nAna\nSSG MCN',
  ]) {
    assert.equal(pleasantryOnly(t), true, t);
    assert.equal(noReplyNeeded(t), true, t);
  }
});

test('a thanks that carries an ask or real content still gets a reply', () => {
  for (const t of [
    'Thank you for your reply. Could you share the rate for two videos?\n\nBest regards,\nKseniya',
    'Thank you for your reply.\nPlease find the brief attached, we would like to post on Dec 15.\n\nBest regards,\nKseniya',
    'Thank you for your reply. We will go with $1,500 for one video.\n\nBest regards,\nKseniya\nOcto Browser',
    'Hi Duncan,\nThanks!\nWe need the invoice by Friday.\nBest,\nKseniya',
  ]) {
    assert.equal(pleasantryOnly(t), false, t);
  }
});

test('the test bank skips a Reply case whose email production never answers', () => {
  const c = { kind: 'Writer', email: { text: 'Thank you for your reply.' }, deal: { brand: 'Octo Browser', creator: 'Duncan' }, expect: { kind: 'Reply' } };
  assert.match(heartbeatSkip(c), /noReplyNeeded/);
  const ask = { ...c, email: { text: 'Thank you for your reply. What is the rate for two videos?' } };
  assert.equal(heartbeatSkip(ask), '');
});
