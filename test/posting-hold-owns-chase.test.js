// System check Dec 20 afternoon, HubSpot x Duncan: Piers wrote on Dec 17 that the content is all fine and the client is
// deciding when it goes live (Posting Hold set). Three days later the cut chase drafted "Thanks for the update ... let us
// know once they confirm", a thank-you for "I will keep you updated" that treated the video as still under review.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { postingHoldOwnsChase } from '../lib/heartbeat.js';

test('a posting hold owns the chase', () => {
  assert.equal(postingHoldOwnsChase({ postingHold: 'waiting for brand to confirm go-live date' }), true);
  assert.equal(postingHoldOwnsChase({ postingHold: 'waiting for brand to confirm go-live date [checked in]' }), true);
});

test('no hold, or only markers left, leaves the cut chase alone', () => {
  assert.equal(postingHoldOwnsChase({ postingHold: '' }), false);
  assert.equal(postingHoldOwnsChase({}), false);
  assert.equal(postingHoldOwnsChase({ postingHold: '[warned 10]' }), false);
});

test('the follow-up chain skips a deal on a posting hold before drafting a cut chase', () => {
  const src = readFileSync(new URL('../lib/heartbeat.js', import.meta.url), 'utf8');
  const skip = src.indexOf('else if (postingHoldOwnsChase(deal))');
  const chase = src.indexOf('else if (brandSilent && !ourMove && holdOk');
  assert.ok(skip > 0 && chase > skip);
});
