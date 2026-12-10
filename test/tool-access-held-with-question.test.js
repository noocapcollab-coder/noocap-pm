// Bug hunter Dec 10: lesson "A tool-access email never replaces an answer to the brand's question" (Panda Security x
// Chris, Nov 18) had no code guard. askToolAccess drafted the fixed access ask to send itself even when the same email
// asked us something, and test bank case panda-chris-content-when-tool-access-nov18 never passed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { toolAccessWhy } from '../lib/inbox.js';
import { autoHoldReason } from '../lib/outbox.js';
import { brandAsksUs } from '../lib/testbank.js';

test('a tool-access draft is held for Harsh when the brand also asked something (Panda Security x Chris)', () => {
  const why = toolAccessWhy('Panda Security', 'when the content will be delivered for approval');
  assert.match(why, /^Needs you:/);
  assert.ok(autoHoldReason({ why, body: 'Hi Camila,\n\nThanks for approving the script...\n\nBest,\nChris\'s Team' }), 'the held draft must not send itself');
});

test('a plain script approval still sends the tool-access ask on its own', () => {
  const why = toolAccessWhy('Panda Security', '');
  assert.doesNotMatch(why, /^Needs you/);
  assert.equal(autoHoldReason({ why, body: "Hi Camila,\n\nThanks for approving the script, we'll move ahead with filming. To record the demo, could you please give access to Panda Security on noocaptools@gmail.com? That's the account we'll use for this video. Please let us know once the access has been given.\n\nBest,\nChris's Team", creator: 'Chris' }), null);
  assert.doesNotMatch(toolAccessWhy('X', 'true'), /^Needs you/);
});

test('the test bank sees a brand question in the email (brandAsksUs)', () => {
  assert.equal(brandAsksUs('Hi Chris,\n\nCan you please provide a response? The client approved the script several says ago and they are waiting to receive the content for approval.\n\nBest,\nCamila'), true);
  assert.equal(brandAsksUs('Hi team,\n\nThe script is approved, go ahead with filming.\n\nBest,\nMia'), false);
});
