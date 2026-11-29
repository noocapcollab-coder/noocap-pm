// Bug hunter, Nov 29. Nightly test bank 21:40 UTC Nov 28: emergent-chris-why-script-nov26 BROKEN again, the writer
// explained our own action with "to keep the process moving" (rule 84). OWN_MOTIVE only knew "to keep the momentum",
// "to keep the ball rolling" and "to keep things moving", so a reply saying "we shared it early to keep the process
// moving" would not have been held for Harsh's answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimsOwnMotive, autoHoldReason } from '../lib/outbox.js';

const wrap = (s) => `Hi Karan,\n\n${s}\n\nBest,\nChris's Team`;

test('"to keep the process moving" and its variants are a made-up motive held for Harsh', () => {
  for (const line of [
    'We shared the script before the agreement to keep the process moving.',
    'The script went out early to keep the project moving forward.',
    'We sent it over to keep things going on our side.',
    'We went ahead with the script to keep production rolling.',
    'We shared it to keep the collaboration progressing.',
  ]) {
    assert.ok(claimsOwnMotive(line), line);
    assert.ok(autoHoldReason({ body: wrap(line), why: 'Reply', creator: 'Chris' }), line);
  }
});

test('"keep" lines that explain no action of ours stay free', () => {
  for (const line of [
    "We'll keep you posted once the video is live.",
    'Please keep the video under 60 seconds.',
    'Let us know if you need anything else to keep in mind.',
    'We will keep an eye out for the updated brief.',
  ]) assert.ok(!claimsOwnMotive(line), line);
});
