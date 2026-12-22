// CapCut x Chris, Dec 22 morning check: "the registration region is US" was written though nobody on our side said it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.PAYMENT_KEYS_SECRET ||= 'test-secret-for-the-safety-checks-only-0123456789';
const { dropUngivenRegion } = await import('../lib/outbox.js');

const body = 'Hi Mia,\n\nOur account UID is 7676360876761269265 and the registration region is US.\n\nBest,\nChris\'s Team';
test('a region nobody gave is taken out', () => {
  const r = dropUngivenRegion(body, '{"question":"Please provide your account UID and let me know whether your registration region is the US or non-US"}'.replace(/US or non-US/, ''));
  assert.equal(r.dropped, 1);
  assert.ok(!/region is US/.test(r.body));
});
test('a region Harsh gave stays', () => {
  const r = dropUngivenRegion(body, '{"harsh_answer":"UID 7676360876761269265, region US"}');
  assert.equal(r.dropped, 0);
});
test('"registered in the US" with no fact is taken out too', () => {
  assert.equal(dropUngivenRegion('The account is registered in the US.', '').dropped, 1);
});
test('ordinary text is left alone', () => {
  assert.equal(dropUngivenRegion('Thanks, the video goes live on Friday.', '').dropped, 0);
});
