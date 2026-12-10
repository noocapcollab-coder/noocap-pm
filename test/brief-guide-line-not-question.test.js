import test from 'node:test';
import assert from 'node:assert/strict';
import { brandAsks } from '../lib/briefs.js';

// System check Dec 10 (KooKo AI x Valeri): a line of the brief's video guide became a WhatsApp question for Harsh:
// "is asking for: an answer to: Pose the exact question viewers ask themselves: \"How do I actually [ACHIEVE GOAL]?\""
test('a brief guide line with a placeholder or a viewer question is not a question to us', () => {
  const brief = 'Thank you for confirming the contract! Credits issued.\nPain point: Pose the exact question viewers ask themselves: "How do I actually [ACHIEVE GOAL]?"\nDemo: show the app.';
  assert.deepEqual(brandAsks(brief), []);
  assert.deepEqual(brandAsks('Hook: What if your phone could edit videos for you?'), []);
});

test('a real question in a brief email is still caught', () => {
  const qs = brandAsks('Please find the brief attached.\nCould you confirm the posting date for Valeri?');
  assert.equal(qs.length, 1);
  assert.match(qs[0], /posting date/);
});
