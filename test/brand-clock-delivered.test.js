import { test } from 'node:test';
import assert from 'node:assert/strict';
import { followupWaitsForBrand, deliveredSinceBrand } from '../lib/brandclock.js';

// Renoise x Chris, as the deal page keeps it (Dec 7-8)
const helen = "📨 2026-12-07 · brand (\"Helen\" <renoise@net.noxinfluencer.com>) · Re: [Renoise] Instagram Content Collaboration Proposal\nHi Chris and team,\n\nThanks for checking in!\n\nHere is our current campaign brief for the 12.7-12.14 window. The brief for the last week of December may still change. We'll send you the final version as soon as it's ready, and we can then agree on the content direction together before you start working on the script.\n\nBest,\nHelen";
const chris = "📨 2026-12-07 · Chris's team · Re: [Renoise] Instagram Content Collaboration Proposal\nHi Helen,\n\nThanks for sharing the brief. We will start drafting the script based on the brief that you shared.";
const script = "📨 2026-12-08 · us (NOOCAP) · Re: [Renoise] Instagram Content Collaboration Proposal\nHi Helen,\n\nAttached is the script draft for your review.\n\nBest,\nChris's Team\n[attached: Renoise_Chris_Script.pdf]";

test('a script sent after the brand said "we will come back" is chased as usual', () => {
  const t = [helen, chris, script].join('\n\n');
  assert.equal(deliveredSinceBrand(t), '2026-12-08');
  assert.equal(followupWaitsForBrand(t, '2026-12-11'), null);
});

test('with nothing sent since, the brand clock still holds the chase', () => {
  const t = [helen, chris].join('\n\n');
  assert.equal(deliveredSinceBrand(t), null);
  assert.match(followupWaitsForBrand(t, '2026-12-11'), /no chase before/);
});

test('a brand email after our delivery starts the clock again', () => {
  const t = [helen, script, helen.replace('2026-12-07', '2026-12-09')].join('\n\n');
  assert.equal(deliveredSinceBrand(t), null);
});
