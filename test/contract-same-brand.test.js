import test from 'node:test';
import assert from 'node:assert/strict';
import { matchDeal } from '../lib/contracts.js';

// Luma AI x Lindsay, Dec 9: the November deal (Invoiced) and the December one (waiting on the agreement) tied on every
// answer Harsh gave, so the PM kept asking "which deal?"
const nov = { id: 'nov1', brand: 'Luma AI', creator: 'Lindsay', stage: 'Invoiced', threadId: '1a1ab9ee4ec39f95', nextAction: 'Waiting on us: Upendra asks to sign the agreement', created: '2026-11-05T10:00:00Z' };
const dec = { id: 'dec1', brand: 'Luma AI', creator: 'Lindsay', stage: 'Brief Received', threadId: '1a1ab9ee4ec39f95', nextAction: "Needs you: Upendra is waiting for Lindsay's signed December agreement", created: '2026-12-03T10:00:00Z' };
const chris = { id: 'c1', brand: 'Luma AI', creator: 'Chris', stage: 'Invoiced', threadId: '1a1ab9ee4ec39f00', nextAction: '', created: '2026-11-04T10:00:00Z' };

test('"Luma AI Lindsay" picks the December deal, not the invoiced November one', () => {
  assert.equal(matchDeal({ caption: 'Luma AI Lindsay' }, [nov, dec, chris])?.id, 'dec1');
  assert.equal(matchDeal({ caption: 'Luma AI' }, [nov, dec])?.id, 'dec1');
});

test('the contract text alone finds it too', () => {
  const text = 'CONTENT CREATION AGREEMENT LUMA CAMPAIGN DECEMBER 2026 NJ AGENCY acting for Luma and LINDSAY GONZALES the Creator';
  assert.equal(matchDeal({ filename: 'Dec_Lindsay_Gonzales_Creator_Agreement_Dec_2026 (signed).pdf', text }, [nov, dec, chris])?.id, 'dec1');
});

test('an open contract on a deal wins; two different brands still ask', () => {
  const a = { ...dec, id: 'a', stage: 'Brief Received', created: '2026-12-01T00:00:00Z' };
  const b = { ...dec, id: 'b', stage: 'Brief Received', created: '2026-12-05T00:00:00Z' };
  assert.equal(matchDeal({ caption: 'Luma AI Lindsay' }, [a, b], { openRows: [{ dealIds: ['a'] }] })?.id, 'a');
  assert.equal(matchDeal({ caption: 'Luma AI Lindsay' }, [a, b])?.id, 'b');
  const other = { id: 'x', brand: 'Lumina', creator: 'Lindsay', stage: 'Brief Received', threadId: '1a1ab9ee4ec39f11', nextAction: 'sign the agreement' };
  assert.equal(matchDeal({ caption: 'Lindsay' }, [dec, other]), null);
});
