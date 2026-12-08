import test from 'node:test';
import assert from 'node:assert/strict';
import { answeredInboxNote, saysWaitingOnUs } from '../lib/heartbeat.js';
import { readFileSync } from 'node:fs';

// Holo AI x Chris: Mateo wrote Nov 25 (also in Chris's inbox), we answered Nov 26, the note stayed and the chase stopped
const note = 'Waiting on us: Holo AI wrote in Chris\'s inbox on 2026-11-25: "Hi Chris, Sorry for the late reply, the script was sent for approval"';

test('the inbox note is answered once our reply is later than the brand email', () => {
  assert.equal(saysWaitingOnUs(note), true);
  assert.equal(answeredInboxNote(note, '2026-11-26T04:25', '2026-11-25T16:35'), true);
});

test('not answered while the brand wrote last, or nothing went out from us', () => {
  assert.equal(answeredInboxNote(note, '2026-11-24T10:00', '2026-11-25T16:35'), false);
  assert.equal(answeredInboxNote(note, '', '2026-11-25T16:35'), false);
  assert.equal(answeredInboxNote(note, '2026-11-25T18:00', '2026-11-25T19:00'), false);
});

test('only the creator-inbox note is cleared, never a real "we owe"', () => {
  assert.equal(answeredInboxNote('We owe: the revised script', '2026-11-26T04:25', '2026-11-25T16:35'), false);
  assert.equal(answeredInboxNote('Waiting on us: CapCut UID for Chris', '2026-12-08T14:00', '2026-12-08T12:26'), false);
});

test('the heartbeat clears it before deciding whose move it is', () => {
  const src = readFileSync(new URL('../lib/heartbeat.js', import.meta.url), 'utf8');
  assert.ok(src.indexOf('answeredInboxNote(deal.nextAction, deal.lastOur, deal.lastBrand)') < src.indexOf('const changesOpen = cardWaits'));
});
