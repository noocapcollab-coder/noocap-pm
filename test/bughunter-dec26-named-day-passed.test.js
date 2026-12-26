// Rule 28 (KooKo AI x Valeri, Dec 26): a Dec 24 reply saying Valeri "will repost the video on Friday" was still waiting
// in Approvals after that Friday passed with no repost, so one tap would have sent a promise for a day already gone.
// PM LESSONS "A waiting draft dies once the brand has moved past it" had a guard for the newer-brand-email half only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { namedDayPassed } from '../lib/outbox.js';

const written = '2026-12-24T09:18:00Z'; // Thursday
const kooko = "Hi Sophia,\n\nThanks for the note. Valeri will repost the video on Friday, and we'll send all four links and the ad codes once it's live.\n\nBest,\nValeri's Team";

test('a waiting draft that names a day for our own action stops once that day has passed', () => {
  const hit = namedDayPassed(kooko, written, new Date('2026-12-26T12:00:00Z'));
  assert.ok(hit);
  assert.match(hit.phrase, /friday/i);
  assert.equal(hit.day, '2026-12-25');
});

test('the same draft is fine on or before the day it names', () => {
  assert.equal(namedDayPassed(kooko, written, new Date('2026-12-25T15:00:00Z')), null);
  assert.equal(namedDayPassed(kooko, written, new Date('2026-12-24T15:00:00Z')), null);
});

test('"this coming Friday", "by Monday" and "next Tuesday" count; a question or the brand\'s day does not', () => {
  assert.ok(namedDayPassed('We will delete the current posts and republish everything this coming Friday.', written, new Date('2026-12-27T15:00:00Z')));
  assert.ok(namedDayPassed("We'll have the revised cut over by Monday.", written, new Date('2026-12-29T15:00:00Z')));
  assert.equal(namedDayPassed("We'll have the revised cut over by Monday.", written, new Date('2026-12-28T15:00:00Z')), null);
  assert.ok(namedDayPassed('Chris plans to film next Tuesday.', written, new Date('2027-01-07T15:00:00Z')));
  assert.equal(namedDayPassed('Could you confirm whether Friday works for the repost?', written, new Date('2026-12-28T15:00:00Z')), null);
  assert.equal(namedDayPassed('Thanks for your notes from Friday.', written, new Date('2026-12-28T15:00:00Z')), null);
});

test('a day for the brand\'s own action never stops our email', () => {
  assert.equal(namedDayPassed('If you can send the brief by Friday, we can start straight away.', written, new Date('2026-12-28T15:00:00Z')), null);
  assert.equal(namedDayPassed('You mentioned the payment will go out on Friday.', written, new Date('2026-12-28T15:00:00Z')), null);
});
