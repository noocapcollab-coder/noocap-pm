import test from 'node:test';
import assert from 'node:assert/strict';
import { offersWayOut, checkDraft } from '../lib/outbox.js';

// Rule 76, Joylo x Chris Nov 23: the follow-up offered the brand cancellation
const joylo = 'Hi Mark,\n\nJust following up on the script we sent on October 1st. Could you let us know if you have any feedback? Or if you prefer to cancel the project, just let us know.\n\nBest,\nChris\'s Team';

test('a follow-up offering to cancel is held', () => {
  assert.equal(offersWayOut(joylo), true);
  assert.equal(offersWayOut('We totally understand if you would rather not move forward.'), true);
  assert.ok(checkDraft({ body: joylo, creator: 'Chris' }).issues.some((i) => /way out/.test(i)));
});

test('ordinary follow-ups and the brand\'s own words are not a way out', () => {
  assert.equal(offersWayOut('Hi Mark,\n\nJust checking in on the script we sent on October 1st. Could you share your feedback when you get a chance?\n\nBest,\nChris\'s Team'), false);
  assert.equal(offersWayOut('If you prefer a different hook, let us know and we will pass it on.'), false);
  assert.equal(offersWayOut('Let us know if you would like to move forward with the second video.'), false);
});
