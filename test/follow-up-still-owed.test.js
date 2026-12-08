// Bug hunter Dec 8: PM LESSONS 'A follow-up asks only for what the brand still owes' had no code guard.
// Vmake AI x Lindsay, Dec 7: the follow-up asked Ana for "the brief from Bruce and the updated contract copy" though we
// sent the signed updated contract on Nov 25 and she confirmed it on Nov 26 (Next Action still listed both).
import test from 'node:test';
import assert from 'node:assert/strict';
import { stillOwed, contractDoneIn } from '../lib/heartbeat.js';

const memory = 'HISTORY:\nNov 25: we sent Ana the signed updated contract.\nNov 26: Ana confirmed the updated contract.\nDec 2: Ana said Bruce will send the brief.\n\nOPEN NOW: Waiting for the brief from Bruce and the updated contract copy';

test('a contract the history shows was exchanged is not chased again (Vmake AI x Lindsay, Dec 7)', () => {
  assert.equal(stillOwed('the brief from Bruce and the updated contract copy', memory), 'the brief from Bruce');
});

test('a contract still owed stays in the follow-up', () => {
  const open = 'HISTORY:\nNov 20: price agreed at $900.\nNov 22: we asked for the contract.\n\nOPEN NOW: Waiting for the contract and the brief';
  assert.equal(contractDoneIn(open), false);
  assert.equal(stillOwed('the contract and the brief', open), 'the contract and the brief');
  assert.equal(contractDoneIn('Dec 1: still waiting for the signed contract.'), false);
  assert.equal(contractDoneIn('Nov 3: brand to send the signed agreement.'), false);
});

test('nothing to drop leaves the text as it was', () => {
  assert.equal(stillOwed('the brief', memory), 'the brief');
  assert.equal(stillOwed('', memory), '');
  assert.equal(stillOwed('the signed contract', memory), '');
});
