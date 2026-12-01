// Bug hunter, Dec 1: the 07:40 UTC test bank after 70c6c8b still reported tripo-lindsay-ad-code-promise-nov30 BROKEN:
// the writer wrote "will follow up as soon as we have it", the filler promise rule 4 forbids. FILLER's
// "as soon as we have" branch only knew get/send/share/pass/forward/provide, so "follow up", "update you",
// "let you know", "come back" and "reach out" with "as soon as / once we have it" went through, and the checking branch
// did not know "follow up" either. Such a draft is now held for Harsh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft } from '../lib/outbox.js';
import { heldByGuards } from '../lib/testbank.js';

const wrap = (s) => `Hi Rajeshwari,\n\n${s}\n\nBest,\nLindsay's Team`;
const held = (s) => checkDraft({ body: wrap(s), creator: 'Lindsay' }).issues.length > 0;

test('"will follow up as soon as we have it" is held (tripo-lindsay-ad-code-promise-nov30)', () => {
  assert.ok(heldByGuards(wrap('We are checking on the ad code and will follow up as soon as we have it.'), 'Lindsay').length > 0);
  assert.ok(held('We will follow up as soon as we have it.'));
  assert.ok(held("We'll update you once we have it."));
  assert.ok(held('We will let you know as soon as we hear back.'));
  assert.ok(held('I will reach out once we receive it.'));
  assert.ok(held('We are checking with the creator and will follow up with you.'));
});

test('a plain follow-up offer with no "as soon as / once we have" stays allowed', () => {
  assert.ok(!held('Please let us know if you have any questions.'));
  assert.ok(!held('Thanks for approving the script, we will start filming.'));
});

test('a billing ask that sends the invoice once details arrive is not newly held', () => {
  assert.ok(!held("Could you share your company name and billing address? We'll send the invoice once we receive them."));
});
