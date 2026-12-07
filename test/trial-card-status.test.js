import test from 'node:test';
import assert from 'node:assert/strict';
import { trialCardStatus } from '../lib/trials.js';

// Harsh, Dec 7: the card stayed at 10- To Post after the first trial version went live
test('the card follows the trial reels', () => {
  assert.equal(trialCardStatus([{ when: 'now' }, { when: '2026-12-07T12:13:00Z' }], '10- To Post'), '12');
  assert.equal(trialCardStatus([{ when: '2026-12-07T12:13:00Z' }], '10- To Post'), 'Scheduled');
  assert.equal(trialCardStatus([{ when: 'now' }], '12- Posted'), '');
  assert.equal(trialCardStatus([{ when: 'now' }], '13- Repost'), '');
  assert.equal(trialCardStatus([], '10- To Post'), '');
});
