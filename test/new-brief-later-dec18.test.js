import { test } from 'node:test';
import assert from 'node:assert/strict';

// Vmake AI x Lindsay, Dec 18: Bruce said the brand wants a new brief in late December; the PM drafted
// "thanks for the new round of notes, revised script in 2 to 3 working days" (held by the send check). System check.
const BRUCE = `Hi Lindsay，
The brand has reviewed your script and feels that quite a few revisions are needed. They also think there may not be enough time to meet the current publishing schedule. Since Christmas is coming up and there will be a break for the holidays. 
The brand plans to provide a new brief in late December. I’ll share it with you as soon as I receive it. Sorry for take your time.
Best,
Bruce
------------------------------------------------------------------
From:noocap collab <noocapcollab@gmail.com>
Subject:Re: Campaign Offer-Vmake AI
Hi Bruce,
Just checking in on the revised script we sent on December 15. Any feedback from your end, or does it look good to move forward?`;

test('a brand promising a new brief later has sent no notes and needs no reply', async () => {
  const { newBriefComingLater, noReplyNeeded } = await import('../lib/unanswered.js');
  assert.equal(newBriefComingLater(BRUCE), true);
  assert.equal(noReplyNeeded(BRUCE), true);
  // real notes or a question still count
  assert.equal(newBriefComingLater('We will send a new brief next week. Meanwhile, please change the hook to show the result first.'), false);
  assert.equal(newBriefComingLater('We plan to provide a new brief in January. Can Lindsay still post before the 30th?'), false);
});
