import test from 'node:test';
import assert from 'node:assert/strict';
import { pitchesOn } from '../lib/outreach.js';
import { promisesStats, holdReason } from '../lib/outreachreply.js';
// Harsh, Jan 1: answers don't use up the day's pitches, the profile link may go out, and the price comes before any audience details
test('answers to brands do not count toward the daily cap', () => {
  const t = '2027-01-01', on = `${t}T14:00:00Z`, old = '2026-12-20T14:00:00Z';
  assert.equal(pitchesOn([
    { status: 'Sent', sentAt: on, lastSentAt: on },
    { status: 'Follow-up 1 sent', sentAt: old, lastSentAt: on },
    { status: 'Negotiating', sentAt: old, lastSentAt: on },
    { status: 'Closed', sentAt: old, lastSentAt: on },
    { status: 'Negotiating', sentAt: on, lastSentAt: on }, // pitched today and answered today: the pitch still counts
    { status: 'Failed', sentAt: on, lastSentAt: on },
    { status: 'Sent', sentAt: old, lastSentAt: old },
  ], t), 3);
});
test('no audience details promised before the price is agreed', () => {
  const ok = 'Hi Jo,\n\nThe rate is $2,000 for one video. Does that work for your budget?\n\nOnce the budget works we can go through the audience details.\n\nThanks,\nHarsh';
  const bad = "Hi Jo,\n\nThe rate is $2,000 for one video.\n\nOn the audience stats and media kit, I'll confirm that and come back to you.\n\nThanks,\nHarsh";
  assert.equal(promisesStats(ok), false); assert.equal(promisesStats(bad), true);
  assert.equal(holdReason({ action: 'quote' }, ok, []), '');
  assert.ok(holdReason({ action: 'quote' }, bad, []));
  assert.equal(holdReason({ action: 'close' }, bad, []), '');
});
test("the creator's own profile link may go out, any other link waits", () => {
  assert.equal(holdReason({ action: 'quote' }, 'His work is here: https://www.instagram.com/duncanrogoff/', []), '');
  assert.ok(holdReason({ action: 'quote' }, 'His work is here: https://evil.example/duncan', []));
});
