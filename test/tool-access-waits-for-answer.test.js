import test from 'node:test';
import assert from 'node:assert/strict';
import { toolAccessWaits } from '../lib/inbox.js';
import { heartbeatSkip } from '../lib/testbank.js';

// Bug hunter Dec 7: test bank panda-chris-content-when-tool-access-nov18 failed at 13:28 UTC. Camila asked when the
// content comes; production would answer with the tool-access template alone, sent on its own after 30 minutes.
const camila = 'Hi Chris,\n\nCan you please provide a response? The client approved the script several says ago and they are waiting to receive the content for approval.\n\nBest,\nCamila';
test('an approval email that also asks us something holds the tool-access ask for Harsh', () => {
  assert.equal(toolAccessWaits(null, camila), true);
  assert.equal(toolAccessWaits({ needs_our_info: true }, 'The script is approved, please go ahead and film.'), true);
  assert.match(heartbeatSkip({ email: { text: camila }, deal: { brand: 'Panda Security', creator: 'Chris' }, expect: { kind: 'Tool access' } }), /held as Needs you/);
});
test('a plain approval still sends the tool-access ask on its own', () => {
  assert.equal(toolAccessWaits({ needs_our_info: false }, 'The script is approved, please go ahead and film it.\n\nBest,\nMia'), false);
  assert.equal(heartbeatSkip({ email: { text: 'Script approved, go ahead and film.' }, deal: {}, expect: { kind: 'Tool access' } }), '');
});
