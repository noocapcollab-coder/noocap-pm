import test from 'node:test';
import assert from 'node:assert/strict';
import { lastOursAt } from '../lib/gmailfiles.js';

// Harsh, Dec 7: emails already answered by hand kept waiting in Approvals
test('our newest message in a Gmail thread is found, drafts and brand messages ignored', () => {
  const ours = (f) => /noocapcollab@|@automateaiconsulting\.com/i.test(f);
  const msg = (from, t, labels = []) => ({ internalDate: String(t), labelIds: labels, payload: { headers: [{ name: 'From', value: from }] } });
  const msgs = [msg('Upendra <upendra@njagency.co>', 100), msg('Lindsay <collab@automateaiconsulting.com>', 200), msg('noocap collab <noocapcollab@gmail.com>', 300, ['DRAFT'])];
  assert.equal(lastOursAt(msgs, ours), 200);
  assert.equal(lastOursAt([msg('Upendra <upendra@njagency.co>', 100)], ours), 0);
});
