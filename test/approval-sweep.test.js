// Harsh, Dec 17: the "approval moves the row to To Post" lesson came back 5 times, each with a new wording. These are
// the real emails from PM LESSONS; the sweep must catch every go-ahead and none of the change requests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { goAhead, missedApproval } from '../lib/approvalsweep.js';

test('approval sweep: the real go-aheads count', () => {
  for (const t of [
    'Hi team, the first draft looks great, approved!',
    'Looks great! When can we go live?',
    "That looks great, we're clear to go live, post today or latest tomorrow",
    'Here is the UTM link. Please send us the link once you\'re live.',
    'Approved, thank you!',
    'All good to go from our side.',
  ]) assert.equal(goAhead(t), true, t);
});

test('approval sweep: change requests and other replies do not', () => {
  for (const t of [
    'Looks great, just one small note: hold this part longer',
    "Thanks for sharing the updated cut! We'll review it and get back to you.",
    'The script looks great, approved',
    'Looks good but can you swap the music at 0:12?',
    'Please hold off posting until Monday',
    'Could you share the thumbnail and title?',
  ]) assert.equal(goAhead(t), false, t);
});

test('approval sweep: reads the newest brand email after our latest cut', () => {
  const now = Date.parse('2026-12-15T10:00:00Z');
  const t = [
    '📨 2026-12-13 · us (NOOCAP) · Re: PromoCut<br />Hi Nicole,<br />Here is the revised cut: https://f.io/abc',
    "📨 2026-12-14 · brand (Nicole <n@promocut.com>) · Re: PromoCut<br />That looks great, we're clear to go live, post today or latest tomorrow<br />On Sat, Dec 13 NOOCAP wrote: here is the revised cut",
  ].join('\n');
  assert.equal(missedApproval(t, now).date, '2026-12-14');
  // a newer brand email asking for a change wins
  assert.equal(missedApproval(t + '\n📨 2026-12-14 · brand (Nicole <n@promocut.com>) · Re<br />Actually one more thing: swap the logo', now), null);
  // too old
  assert.equal(missedApproval(t, Date.parse('2026-12-25T00:00:00Z')), null);
  // no cut sent yet
  assert.equal(missedApproval(t.split('\n')[1], now), null);
});
