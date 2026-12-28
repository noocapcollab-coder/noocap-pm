// Holo AI x Chris, Dec 28: the PM asked Bruna for the contract and brief, though the deal had been running since Nov 17
// (contract signed, script sent). The deal was looked for only within 30 days of our last email.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dealOfLead, briefChaseDue } from '../lib/leads.js';

const holo = { creator: 'Chris', brand: 'Holo AI', threadId: '1a18cf31ce415f07', created: '2026-11-01T10:00:00Z', lastOur: '2026-12-23T10:08:00Z' };
const deal = { creator: 'Chris', brand: 'Holo AI', threadId: '1a1e609e6bc5784f', created: '2026-11-17T09:00:00Z' };

test('a running deal stops the contract and brief chase however long ago it opened', () => {
  const d = dealOfLead(holo, [deal]);
  assert.equal(d, deal);
  const base = { status: 'Locked', nextStep: 'Handed to noocapcollab: waiting for the brief', lastOur: holo.lastOur, lastBrand: '2026-12-22T16:58:00Z', n: 0, now: Date.parse('2026-12-28T05:21:00Z') };
  assert.equal(briefChaseDue({ ...base, dealHasBrief: false }), 'chase'); // what went wrong
  assert.equal(briefChaseDue({ ...base, dealHasBrief: !!d }), null);
  assert.ok(dealOfLead({ ...holo, lastOur: '2027-06-01T00:00:00Z' }, [deal])); // our later emails never move it out
});

test('the same thread is the deal whatever the brand is called; another creator or an older campaign is not', () => {
  assert.ok(dealOfLead({ ...holo, brand: 'Arch Agency' }, [{ ...deal, threadId: holo.threadId }]));
  assert.equal(dealOfLead(holo, [{ ...deal, creator: 'Valeri' }]), null);
  assert.equal(dealOfLead({ ...holo, created: '2026-12-20T00:00:00Z' }, [{ ...deal, created: '2026-10-01T00:00:00Z' }]), null);
  assert.equal(dealOfLead({ ...holo, brand: '' }, [{ ...deal, brand: '' }]), null);
});
