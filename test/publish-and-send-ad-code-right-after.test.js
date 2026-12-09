// Bug hunter, Dec 9: test bank capcut-chris-cleared-to-post-nov16 failed at 15:51 UTC with "We will publish the video
// as required and send over the 60-day ad code along with the live link right after." The ad-code promise guard in
// FILLER (lib/outbox.js) only matched "we will send ... ad code" with the verb straight after "will", and a sentence
// ending on a bare "right after" was not a timing promise, so checkDraft let it through (rules 4 and 6).
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft } from '../lib/outbox.js';

test('"we will publish it and send over the ad code" is held (capcut-chris-cleared-to-post-nov16, Dec 9)', () => {
  for (const s of [
    "Hi Mia, We will publish the video as required and send over the 60-day ad code along with the live link right after. Best, Chris's Team",
    'We will post the reel and then share the spark code with you.',
    'We will share the live link right after.',
    "We'll send it right afterwards.",
  ]) assert.ok(checkDraft({ body: s }).issues.length > 0, s);
});

test('a real ad code or a plain answer still passes', () => {
  for (const s of [
    'We will publish the video as required. Here is the 60-day ad code: AB12CD34.',
    'Thanks Mia, the video passed review and we have noted the two-day posting gap.',
    'Right after the intro, the product shot comes in, as you asked.',
  ]) assert.equal(checkDraft({ body: s }).issues.length, 0, s);
});
