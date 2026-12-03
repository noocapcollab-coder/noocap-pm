// System check Dec 3 (Squarespace x Duncan): a date question hid the real ask (Duncan's Forma email) in the WhatsApp ask.
import test from 'node:test';
import assert from 'node:assert/strict';

test('a date question in a brief email never hides the other ask from Harsh', async () => {
  const { latestPart, brandAsks, infoNeed } = await import('../lib/briefs.js');
  const email = "Hi there-\n\nThank you for taking this over! Confirming the terms on our end.\n\nWe're getting Squarespace's final sign-off on the ads piece and will send\nthe agreement as soon as it's in. The brief is attached again here, and\nconcepts are due tomorrow Thu 12/3. Could you also send the email Duncan\nwould like to use for Forma? Once he's added, please confirm when he has access.\n\nThanks,\nGabbie";
  const need = infoNeed(brandAsks(latestPart(email)));
  assert.match(need, /Forma/);
  assert.match(need, /^an answer to:/);
  // a plain date question still reads as a date ask
  assert.match(infoNeed(['When can we expect the script?']), /^the dates to give them: When can we expect the script\?/);
});
