import test from 'node:test';
import assert from 'node:assert/strict';
import { billedDealFor } from '../lib/money.js';
const nbk = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const oct = { brand: 'Runway AI', creator: 'Chris', stage: 'Paid', invoiceSent: '2026-10-29', linkedVideo: '' };
const v = { id: '43a508e99dda8154a83ee77c840a2011', creator: 'Chris' };
test("a new campaign's second video never takes the old campaign's payment (Runway x Chris #2)", () => {
  assert.equal(billedDealFor([oct, { brand: 'Runway AI', creator: 'Chris', stage: 'Posted', invoiceSent: null }], v, nbk('Runway AI'), nbk), null);
});
test('a video of a deal invoiced up front still counts as invoiced, the newest invoice first', () => {
  const dec = { ...oct, stage: 'Invoiced', invoiceSent: '2026-12-20' };
  assert.equal(billedDealFor([oct, dec], v, nbk('Runway AI'), nbk), dec);
  assert.equal(billedDealFor([oct, { ...oct, stage: 'Approved', invoiceSent: null, paused: true }], v, nbk('Runway AI'), nbk), oct);
});
