import test from 'node:test';
import assert from 'node:assert/strict';
import { hasUngivenFiller, needsFillerRewrite } from '../lib/outbox.js';

// Test bank, Nov 29 17:06 UTC: topview-lindsay-posting-now-nov26 was BROKEN. The writer promised "we are getting it
// posted" with no time word, which the time-bound FILLER parts let through (rule 4: no posting promise Harsh didn't give).
test('"we are getting it posted" with no time is a filler promise (topview-lindsay-posting-now-nov26, Nov 29)', () => {
  for (const s of [
    'We are getting it posted.',
    'Thanks for approving, we are getting it posted and will share the link.',
    "We're getting the reel published.",
    'Lindsay is getting it posted.',
    "We're now getting it live.",
  ]) {
    assert.ok(hasUngivenFiller(s), s);
    assert.ok(needsFillerRewrite(s), s);
  }
});

test('questions and other "getting it" lines stay allowed', () => {
  for (const s of [
    'Are we getting it posted on the 3rd as planned?',
    'We are getting it right.',
    'Thanks for getting it over to us.',
    'The reel is live now: https://x.com/1',
  ]) assert.ok(!hasUngivenFiller(s), s);
});
