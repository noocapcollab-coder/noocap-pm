import test from 'node:test';
import assert from 'node:assert/strict';
import { threadContracts } from '../lib/invoicing.js';

test('a contract signed in the old thread after its invoice belongs to the new campaign deal (Luma AI x Chris #2)', () => {
  const same = [
    { id: 'nov', status: 'Signed & returned', received: '2026-11-09T10:00:00Z', deals: ['bd65'] },
    { id: 'dec', status: 'Signed & returned', received: '2026-12-04T07:54:00Z', deals: ['bd65'] },
  ];
  const r = threadContracts('bd107', [], same, [{ id: 'bd65', invoiceSent: '2026-11-27' }]);
  assert.deepEqual(r.read, ['dec']);
  assert.deepEqual(r.move, ['dec']);
});
test('nothing is borrowed when the other deal was never invoiced or the contract is unsigned', () => {
  const same = [{ id: 'dec', status: 'Signed & returned', received: '2026-12-04', deals: ['bd65'] }];
  assert.deepEqual(threadContracts('bd107', [], same, [{ id: 'bd65', invoiceSent: '' }]).read, []);
  assert.deepEqual(threadContracts('bd107', ['own'], [{ ...same[0], status: 'Needs signing' }], [{ id: 'bd65', invoiceSent: '2026-11-27' }]).read, ['own']);
});
