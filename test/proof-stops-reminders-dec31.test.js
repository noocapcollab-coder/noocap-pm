import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proofSentFor, proofCheckDue } from '../lib/heartbeat.js';

const zeely = { invoiceSent: '2026-11-03', agentNotes: '[2026-10-06] Brief received.\n[2026-12-23] Brand sent payment proof; waiting for the money to land.' };
test('payment proof stops the brand reminders (Zeely AI x Duncan, Harsh Dec 31)', () => {
  assert.equal(proofSentFor(zeely), '2026-12-23');
  assert.equal(proofSentFor({ ...zeely, invoiceSent: '2026-12-28' }), '', 'proof of an earlier invoice never quiets a new one');
  assert.equal(proofSentFor({ invoiceSent: '2026-11-03', agentNotes: '[2026-11-13] Victoria only said it was sent; no proof came' }), '');
  assert.equal(proofSentFor({}), '');
});
test('"has not landed" starts them again, a newer proof stops them again', () => {
  const back = { ...zeely, agentNotes: `${zeely.agentNotes}\n[2026-12-30] Proof checked: money has not landed` };
  assert.equal(proofSentFor(back), '');
  assert.equal(proofSentFor({ ...back, agentNotes: `${back.agentNotes}\n[2027-01-02] Brand sent payment proof; waiting` }), '2027-01-02');
});
test('Harsh is asked every 3 days instead', () => {
  assert.equal(proofCheckDue(zeely, '2026-12-25'), false);
  assert.equal(proofCheckDue(zeely, '2026-12-26'), true);
  assert.equal(proofCheckDue({ ...zeely, lastReminder: '2026-12-26' }, '2026-12-28'), false);
  assert.equal(proofCheckDue({ ...zeely, lastReminder: '2026-12-26' }, '2026-12-29'), true);
});
