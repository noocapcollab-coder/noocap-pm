import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, promisesWork } from '../lib/outbox.js';

// Bug hunter Dec 11 (20:45 UTC): the 19:26 UTC test bank scored holo-valeri-when-seen-nov24 BROKEN with
// "I am checking on this with the team now." for Milda's "when was this seen?". A bare claim that someone on our side is
// looking into it, with no answer, is the same filler as "we are checking" (rule 4): only Harsh has the answer.

test('"I am checking on this with the team now" is held (holo-valeri-when-seen-nov24, Dec 11 19:26)', () => {
  const body = "Hi Milda,\n\nI am checking on this with the team now.\n\nBest,\nValeri's Team";
  assert.equal(promisesWork(body), true);
  assert.ok(checkDraft({ body, creator: 'Valeri' }).issues.length > 0);
});

test('other bare "looking into it" status claims are held too', () => {
  for (const s of ["We're looking into this.", 'We are checking with the team on this.', "I'm checking with our team now.", 'Our team is looking into it for you.']) {
    assert.equal(promisesWork(`Hi Milda,\n\n${s}\n\nBest,\nValeri's Team`), true, s);
  }
});

test('follow-up check-ins and questions are left alone', () => {
  for (const s of ['Just checking in on the script we sent on Dec 3, did you get a chance to review it?', "I'm just checking in to see if you had any feedback on the cut.", 'Could you check on this with your team?', 'We checked on this and the ad ran from Nov 3 to Nov 10.']) {
    assert.equal(promisesWork(`Hi Milda,\n\n${s}\n\nBest,\nValeri's Team`), false, s);
  }
});
