// Rule 126 (ChatGPT x Duncan, Dec 25): a payment chase auto-sent to Delton at 19:05 UTC on Christmas Day said
// "now that the holidays have passed". Chases go out no matter what (rule 80), so the false timing clause comes out
// and the ask stays. PM LESSONS "A chase never states a timing fact that isn't true on the day it sends" had no guard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dropFalseTiming, falseTimingClaim } from '../lib/outbox.js';

const XMAS = new Date('2026-12-25T19:05:00Z');
const delton = 'Hi Delton,\n\nI hope you had a great Christmas! Now that the holidays have passed, could you share when the payment for INV-004 ($1,800) will land?\n\nBest,\nDuncan\'s Team';

test('Christmas Day chase loses "now that the holidays have passed" and keeps the payment ask', () => {
  const out = dropFalseTiming(delton, XMAS);
  assert.doesNotMatch(out, /holidays have passed/i);
  assert.match(out, /Could you share when the payment for INV-004 \(\$1,800\) will land\?/);
  assert.match(out, /^Hi Delton,/);
  assert.match(out, /Duncan's Team$/);
});

test('the claim is flagged during the holiday stretch in New York time, and left alone once it is over', () => {
  assert.ok(falseTimingClaim('Now that the holidays are over, when can we expect payment?', XMAS));
  assert.ok(falseTimingClaim('With the holiday season behind us, any update?', new Date('2026-12-31T15:00:00Z')));
  assert.ok(falseTimingClaim('Now that the new year has started, any news?', new Date('2026-12-30T15:00:00Z')));
  assert.equal(falseTimingClaim('Now that the holidays have passed, when can we expect payment?', new Date('2027-01-05T15:00:00Z')), null);
  assert.equal(dropFalseTiming(delton, new Date('2027-01-05T15:00:00Z')), delton);
  // 00:30 UTC Jan 2 is still Jan 1 in New York
  assert.ok(falseTimingClaim('Now that the holidays have passed, any update?', new Date('2027-01-02T00:30:00Z')));
});

test('Thanksgiving and week-over claims are checked against the brand\'s calendar', () => {
  assert.ok(falseTimingClaim('Now that Thanksgiving is over, any update on the cut?', new Date('2026-11-24T15:00:00Z')));
  assert.equal(falseTimingClaim('Now that Thanksgiving is over, any update on the cut?', new Date('2026-11-30T15:00:00Z')), null);
  assert.ok(falseTimingClaim('Now that the week is over, could you share feedback?', new Date('2026-12-22T15:00:00Z'))); // Tuesday
  assert.equal(falseTimingClaim('Now that the week is over, could you share feedback?', new Date('2026-12-18T20:00:00Z')), null); // Friday afternoon
});

test('trailing and mid-sentence forms are trimmed without losing the question', () => {
  const out = dropFalseTiming('Hi Joe,\n\nCould you confirm the payment date, now that the holidays are behind us?\n\nBest,\nChris\'s Team', XMAS);
  assert.match(out, /Could you confirm the payment date\?/);
  assert.doesNotMatch(out, /holidays/);
  const only = dropFalseTiming('Hi Joe,\n\nI hope the holidays are now behind you.\nWhen can we expect payment?\n\nBest', XMAS);
  assert.doesNotMatch(only, /behind you/);
  assert.match(only, /When can we expect payment\?/);
});

test('a plain holiday greeting or a true statement is untouched', () => {
  const ok = 'Hi Delton,\n\nI hope you are having a lovely holiday. When can we expect the payment?\n\nBest';
  assert.equal(dropFalseTiming(ok, XMAS), ok);
  assert.equal(falseTimingClaim('Once the holidays have passed, could you check on it?', XMAS), null);
});
