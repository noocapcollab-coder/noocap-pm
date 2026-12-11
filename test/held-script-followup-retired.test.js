// Bug hunter Dec 11: Holo AI x Chris. The script went to Mateo on Nov 19, he said it was with the client on Nov 25, and
// the Dec 8 follow-up was held by the second check ("the brand told us they are waiting on their client"). A waiting
// Follow-up blocks every newer one, and only a cut waiting on approval ever replaced a held one, so the script chase
// stopped for good although Harsh's rule chases a script the brand owes every 3 days until they answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { heldFollowUpToRetire } from '../lib/heartbeat.js';

const now = Date.parse('2026-12-11T13:30:00Z');
const heldWhy = "Needs you: second check says No follow-up to the brand while we owe the next cut or script (or while the brand told us they are waiting on their client); Count the wait from the latest email we sent in the thread (Nov 26) · No reply for 12 days at Script Sent";

test('a script follow-up the second check held for over a day is replaced (Holo AI x Chris)', () => {
  assert.equal(heldFollowUpToRetire({ cutWait: false, scriptWait: true, why: heldWhy, createdTime: '2026-12-08T09:06:38Z', now }), true);
});

test('a cut follow-up held for any reason is still replaced after a day', () => {
  assert.equal(heldFollowUpToRetire({ cutWait: true, scriptWait: false, why: 'Needs you: made-up detail', createdTime: '2026-12-08T09:06:38Z', now }), true);
});

test('a fresh hold, a guard hold on a script wait, or a draft that is not held stays', () => {
  assert.equal(heldFollowUpToRetire({ cutWait: false, scriptWait: true, why: heldWhy, createdTime: '2026-12-11T02:00:00Z', now }), false);
  assert.equal(heldFollowUpToRetire({ cutWait: false, scriptWait: true, why: 'Needs you: the email names a contact who is not on the thread', createdTime: '2026-12-08T09:06:38Z', now }), false);
  assert.equal(heldFollowUpToRetire({ cutWait: false, scriptWait: true, why: 'No reply for 3 days at Script Sent. Sends on its own in 30 min unless you reject it.', createdTime: '2026-12-08T09:06:38Z', now }), false);
  assert.equal(heldFollowUpToRetire({ cutWait: false, scriptWait: false, why: heldWhy, createdTime: '2026-12-08T09:06:38Z', now }), false);
});
