// System check, Dec 6. Median.co x Duncan: Hamad wrote "After several follow-ups, we still haven't received your
// mailing address. We've decided not to move forward with this partnership." It was short and had no link, number or
// money word, so isTrivial() skipped the record rebuild and Deal Memory kept "Waiting on brand: to send the contract".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTrivial } from '../lib/memory.js';

test('a short email that ends or pauses the deal is never trivial', () => {
  for (const t of [
    "Hi, After several follow-ups, we still haven't received your mailing address. We've decided not to move forward with this partnership. Best wishes, Hamad",
    'Hi team, we have to cancel this one. Thanks, Ana',
    'We are putting this campaign on hold for now. Best, Joe',
    "Unfortunately we won't be moving ahead. Best, Kim",
  ]) assert.equal(isTrivial(t), false, t);
});

test('a plain thank-you is still trivial', () => {
  assert.equal(isTrivial('Thanks! Looking forward to it. Best, Hamad'), true);
  assert.equal(isTrivial('Received, will review soon.'), true);
});

import { brandWalkedAway } from '../lib/memory.js';
test('a brand walking away is recognised, a normal reply is not', () => {
  assert.ok(brandWalkedAway("After several follow-ups, we still haven't received your mailing address. We've decided not to move forward with this partnership."));
  assert.ok(brandWalkedAway('We will not be moving forward with the campaign.'));
  assert.ok(brandWalkedAway('We have to cancel this collaboration, sorry.'));
  assert.ok(!brandWalkedAway('Looking forward to moving forward with the script!'));
  assert.ok(!brandWalkedAway('Thanks! Looking forward to the new dates and address.'));
});
