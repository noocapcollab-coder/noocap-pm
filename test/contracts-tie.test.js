import test from 'node:test';
import assert from 'node:assert/strict';
import { matchDeal } from '../lib/contracts.js';

// Harsh, Dec 7: "Luma AI" for Lindsay's December contract tied two Luma AI x Lindsay deals
test('two deals of the same brand and creator: the one with a real thread waiting on the contract wins', () => {
  const deals = [
    { brand: 'Luma AI', creator: 'Lindsay', stage: 'Inbound', threadId: '42cc5508-cc56-4211-85b3-99922b203d13@email.android.com', nextAction: 'Needs you: does Lindsay join the December campaign?' },
    { brand: 'Luma AI', creator: 'Lindsay', stage: 'Invoiced', threadId: '1a1f40f2dbcc1930', nextAction: 'Waiting on us: Review and sign the December campaign contract' },
    { brand: 'Luma AI', creator: 'Chris', stage: 'Brief Received', threadId: '1a1ab9ee4ec39f95', nextAction: '' },
  ];
  const lindsay = deals.filter((d) => d.creator === 'Lindsay');
  assert.equal(matchDeal({ caption: 'Luma AI' }, lindsay)?.threadId, '1a1f40f2dbcc1930');
  // different creators tied: still ask
  assert.equal(matchDeal({ caption: 'Luma AI' }, [deals[1], deals[2]]), null);
});
