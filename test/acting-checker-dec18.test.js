import test from 'node:test';
import assert from 'node:assert/strict';
import { ruleChange, actsOnWorld } from '../lib/inbox.js';
import { decisionText } from '../lib/verify.js';

test('a keyword rule turning a reply into a video approval is marked', () => {
  const x = { event: 'video_feedback', video_approved: true };
  assert.equal(ruleChange({ event: 'brand_reply', video_approved: false }, x), 'brand reply → video approved');
  x.rule_changed = ruleChange({ event: 'brand_reply' }, x);
  assert.ok(decisionText(x).includes('keyword rule changed'));
});
test('no mark when the reader decided it, or the rule only calms things down', () => {
  assert.equal(ruleChange({ event: 'video_feedback', video_approved: true }, { event: 'video_feedback', video_approved: true }), '');
  assert.equal(ruleChange({ event: 'script_changes' }, { event: 'brand_reply' }), '');
});
test('approvals, notes and payments go to the checker; plain replies do not', () => {
  assert.equal(actsOnWorld({ event: 'video_feedback', video_approved: true }), true);
  assert.equal(actsOnWorld({ event: 'payment_confirmed' }), true);
  assert.equal(actsOnWorld({ event: 'script_changes', feedback: 'cut the intro' }), true);
  assert.equal(actsOnWorld({ event: 'brand_reply' }), false);
  assert.equal(actsOnWorld({ event: 'video_feedback', video_approved: false, feedback: '' }), false);
});
