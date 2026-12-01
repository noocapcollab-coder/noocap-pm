// Afternoon system check, Dec 1 (Emergent x Chris): the brand's 07:37 UTC "any update?" was listed after our 07:38 UTC
// reply on the deal page (days only), so the hourly reply check drafted the same answer again. Same-day order now comes
// from Last Brand Reply / Last Our Reply.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answeredSameDay } from '../lib/unanswered.js';

test('our reply a minute after the brand on the same day counts as answered (Emergent x Chris, Dec 1)', () => {
  assert.equal(answeredSameDay('2026-12-01', '2026-12-01T13:07:00+05:30', '2026-12-01T13:08:00+05:30'), true);
});
test('a brand email after our newest reply is still unanswered', () => {
  assert.equal(answeredSameDay('2026-12-01', '2026-12-01T13:08:00+05:30', '2026-12-01T13:07:00+05:30'), false);
  assert.equal(answeredSameDay('2026-12-01', '2026-12-01T13:08:00+05:30', ''), false);
});
test('an older reply from us on another day does not answer it', () => {
  assert.equal(answeredSameDay('2026-12-01', '2026-11-28T10:00:00+05:30', '2026-11-27T10:00:00+05:30'), false);
});
