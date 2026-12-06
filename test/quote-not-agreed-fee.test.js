import test from 'node:test';
import assert from 'node:assert/strict';
import { rateFromMemory, onlyWeNamedIt } from '../lib/invoicing.js';

// Bug hunter, Dec 6: ElevenLabs x Valeri (BD-74, Posted). Our team quoted Yulia "$350 USD for 30 days of whitelisting"
// at 08:4x UTC; the memory writer put it on the AGREED line, the invoicing step set Final Rate $350 "from the agreed
// rate in the deal's email history" and the billing_after_post ask went to Yulia on its own a minute later.
const MEM = 'AGREED: rate \\$350 USD for 30 days of whitelisting. Deliverables, usage rights, payment terms, and agreed dates not otherwise stated in emails or deal fields.<br /><br />HISTORY:<br />2026-10-31 creator published Instagram Reel for ElevenLabs<br />2026-11-11 brand approved republished content and one-week analytics timeline<br />2026-12-06 us stated rate for 30 days of whitelisting is \\$350 USD<br />2026-12-06 us requested company billing details';

test('our own quote for whitelisting is never the deal fee', () => {
  assert.equal(rateFromMemory(MEM), null);
});

test('an amount only our side named is a quote, not an agreement', () => {
  const mem = 'AGREED: rate $900 for one reel.<br />HISTORY:<br />2026-12-01 us quoted $900 for one reel';
  assert.equal(onlyWeNamedIt(mem, 900), true);
  assert.equal(rateFromMemory(mem), null);
});

test('a rate the brand wrote or accepted still counts', () => {
  assert.equal(rateFromMemory('AGREED: rate $900 for one reel.<br />HISTORY:<br />2026-12-01 us quoted $900<br />2026-12-02 brand accepted $900 for one reel'), 900);
  assert.equal(rateFromMemory('AGREED: Rate: $1200. Deliverables: 1 reel'), 1200);
  assert.equal(rateFromMemory('AGREED: Rate 1,400 USD for 2 reels.<br />HISTORY:<br />2026-11-02 brand offered $1,400 for 2 reels'), 1400);
});
