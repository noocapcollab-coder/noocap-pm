import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sameContractSend } from '../lib/contracts.js';

// Luma AI x Lindsay, Dec 9-10: the same signed agreement went to Upendra twice
const now = Date.parse('2026-12-10T20:02:00Z');
test('a send of the same file to the same deal is found', () => {
  const rows = [{ why: 'Signed contract sent from WhatsApp (sends on its own): Luma AI × Lindsay · file: dec_lindsay_gonzales_creator_agreement_dec_2026 (signed).pdf', created: '2026-12-09T17:14:00Z' }];
  assert.ok(sameContractSend(rows, 'Dec_Lindsay_Gonzales_Creator_Agreement_Dec_2026 (signed).pdf', now));
  assert.equal(sameContractSend(rows, 'Amendment (signed).pdf', now), null);
});

test('an older row without the file name blocks a resend for 7 days', () => {
  const rows = [{ why: 'Signed contract sent from WhatsApp (sends on its own): Luma AI × Lindsay', created: '2026-12-09T17:14:00Z' }];
  assert.ok(sameContractSend(rows, 'x.pdf', now));
  assert.equal(sameContractSend(rows, 'x.pdf', Date.parse('2026-12-20T00:00:00Z')), null);
  assert.equal(sameContractSend([{ why: 'Reply: thanks', created: '2026-12-09T17:14:00Z' }], 'x.pdf', now), null);
});

test('the sender checks before anything is uploaded or sent', () => {
  const src = readFileSync(new URL('../lib/contracts.js', import.meta.url), 'utf8');
  const i = src.indexOf('export async function sendSignedContract');
  assert.ok(src.indexOf('contractAlreadySent(deal, file.filename)', i) < src.indexOf('downloadMedia', i));
});
