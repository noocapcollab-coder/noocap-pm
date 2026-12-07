import test from 'node:test';
import assert from 'node:assert/strict';
import { promisesWork, checkDraft } from '../lib/outbox.js';

// Bug hunter Dec 7: test bank atoms-lindsay-demo-promise-dec1 BROKEN at 16:36 UTC with "We will share the website demo
// and design mockups for your review before filming begins." May asked for a demo nobody on our side had confirmed;
// the earlier shape ("we're preparing ... and will share") was caught, the bare "we will share the demo" was not.
test('a promise to share a demo or mockups nobody confirmed is held', () => {
  const body = "Hi May,\n\nThanks for your note. We will share the website demo and design mockups for your review before filming begins.\n\nBest,\nLindsay's Team";
  assert.equal(promisesWork(body), true);
  assert.ok(checkDraft({ body, creator: 'Lindsay' }).issues.length > 0);
  assert.equal(promisesWork("We'll send over a prototype of the landing page next."), true);
});
test('a question about the demo, or a plain thanks, is not a promise', () => {
  assert.equal(promisesWork('Would you like us to share a demo of the site before filming?'), false);
  assert.equal(promisesWork('Thanks for sharing the demo, it looks great.'), false);
});
