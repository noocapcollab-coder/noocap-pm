import test from 'node:test';
import assert from 'node:assert/strict';
import { videoApprovalIn } from '../lib/inbox.js';
import { feedbackComingLater } from '../lib/unanswered.js';

const allina = `Hello Chris and team,

I'm Allina, and I'll be taking over the campaign from Natalie moving forward. Lovely to meet you!

Yes, exactly! As per our agreement, we're moving forward with two videos for Runway.

Thank you for sharing the first video draft! I'll get it reviewed and get back to you with feedback. In the meantime, could you please share the written concept for the second video by EOD today so we can get it approved and move forward with production?

Best,`;

test('Runway Dec 18: "so we can get it approved" about the next concept is not a video approval', () => {
  assert.equal(videoApprovalIn(allina), false);
  assert.equal(feedbackComingLater(allina), true);
});
test('real approvals still count', () => {
  assert.equal(videoApprovalIn('The video is approved, go ahead and post it.'), true);
  assert.equal(videoApprovalIn('Hi! The draft looks great and is approved.'), true);
});

import { threadDeal } from '../lib/inbox.js';
test('Runway Dec 18: the thread email goes to BD-87, not its noted copy BD-97', () => {
  const deals = [
    { id: 'bd87', brand: 'Runway AI', creator: 'Chris', stage: 'Submitted', threadId: 't1', created: '2026-11-17', notes: '' },
    { id: 'bd97', brand: 'Runway AI', creator: 'Chris', stage: 'Contract', threadId: 't1', created: '2026-11-20', notes: 'Bug hunter Dec 2: DUPLICATE of BD-87 (Runway AI x Chris)', paused: true },
  ];
  assert.equal(threadDeal(deals, { threadId: 't1', text: 'Thanks for the draft' }).id, 'bd87');
});
