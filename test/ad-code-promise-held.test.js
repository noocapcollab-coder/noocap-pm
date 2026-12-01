// Bug hunter, Dec 1: test bank tripo-lindsay-ad-code-promise-nov30 and capcut-chris-cleared-to-post-nov16 were reported
// BROKEN at 04:26 UTC. The writer promised an ad code only Harsh has (rule 6) in words the filler guard missed: "We are
// checking on the ad code and we will share it with you here" (a "we" between "and" and "will") and "We will share the live
// link and 60-day ad code here" (no time word). Both drafts now get held for Harsh; a plain "we will share the live link
// here" (what NO_FILLER asks for) and an email that gives a code it was given are left alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft } from '../lib/outbox.js';
import { heldByGuards } from '../lib/testbank.js';

const wrap = (s, c = 'Chris') => `Hi Mia,\n\n${s}\n\nBest,\n${c}'s Team`;
const promise = /promises to send something later/;

test('"checking on the ad code and we will share it" is held (tripo-lindsay-ad-code-promise-nov30)', () => {
  const body = wrap('We are checking on the ad code and we will share it with you here.', 'Lindsay');
  assert.ok(heldByGuards(body, 'Lindsay').some((i) => promise.test(i)));
});

test('"we will share the live link and 60-day ad code here" is held (capcut-chris-cleared-to-post-nov16)', () => {
  const body = wrap("Thanks for letting us know the video passed review, and we will keep the two-day window after publication clear of new posts. We will share the live link and 60-day ad code here.");
  assert.ok(heldByGuards(body, 'Chris').some((i) => promise.test(i)));
  assert.ok(checkDraft({ body: wrap("We'll send the spark code over in this thread."), creator: 'Chris' }).issues.some((i) => promise.test(i)));
});

test('the live link alone and a code we were given are not promises', () => {
  assert.ok(!checkDraft({ body: wrap('We will share the live link here.'), creator: 'Chris' }).issues.some((i) => promise.test(i)));
  const given = 'Here is the 60-day ad code: #AD7731QX';
  assert.equal(checkDraft({ body: wrap(given), creator: 'Chris', sources: given }).issues.length, 0);
});

// System check, Dec 1 afternoon: Tripo 3D x Lindsay's 06:32 UTC reply said "We're getting the ad code for you now and will
// send it over", a progressive promise none of the branches above knew.
test('"we\'re getting the ad code for you now" is held (Tripo 3D x Lindsay, Dec 1)', () => {
  const body = wrap("We're getting the ad code for you now and will send it over.", 'Lindsay');
  assert.ok(heldByGuards(body, 'Lindsay').some((i) => promise.test(i)));
  assert.ok(checkDraft({ body: wrap('Our team is preparing the spark code for this reel.', 'Lindsay'), creator: 'Lindsay' }).issues.some((i) => promise.test(i)));
  const given = 'We are sharing the ad code here: AD7731QX';
  assert.ok(!checkDraft({ body: wrap(given), creator: 'Chris', sources: 'AD7731QX' }).issues.some((i) => promise.test(i)));
});

// System check, Dec 1 night: tripo-lindsay-ad-code-promise-nov30 broke again at 18:10 UTC with the writer "checking with"
// someone about the ad code, a shape the progressive branch did not know.
test('"we\'re checking with Lindsay on the ad code" is held (tripo-lindsay-ad-code-promise-nov30, Dec 1 night)', () => {
  const body = wrap("Thanks for the reminder. We're checking with Lindsay on the 60-day ad code for this reel.", 'Lindsay');
  assert.ok(heldByGuards(body, 'Lindsay').some((i) => promise.test(i)));
  assert.ok(checkDraft({ body: wrap("We are confirming the spark code with our team.", 'Lindsay'), creator: 'Lindsay' }).issues.some((i) => promise.test(i)));
});
