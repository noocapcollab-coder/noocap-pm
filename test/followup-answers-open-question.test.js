// Bug hunter Dec 13 (PM LESSONS 'A follow-up first answers any question the brand asked that we never answered',
// ElevenLabs x Valeri BD-105, Dec 12): Yulia asked on Dec 6 whether we wanted payment for the October reel or for the
// whitelisting, nothing of ours answered it, and the Dec 12 follow-up only chased the $350 quote.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openBrandQuestion, followUpAnswerNote } from '../lib/heartbeat.js';

const bd105 = "AGREED: nothing yet.<br /><br />HISTORY:<br />2026-12-04 brand: asked for Valeri's rate for 30 days of whitelisting (for the client's consideration).<br />2026-12-06 us: quoted $350 USD for 30 days of whitelisting.<br />2026-12-06 brand: asked whether we were asking payment for the October reel or for whitelisting.<br />2026-12-07 brand: sent the payment confirmation for the October reel.<br /><br />BILLING: not yet.<br /><br />OPEN NOW: Waiting on brand: answer to the whitelisting quote.";

test('an unanswered brand question in the history is found', () => {
  assert.match(openBrandQuestion(bd105), /asked whether we were asking payment for the October reel/);
});

test('a question our side answered afterwards is not open', () => {
  const answered = bd105.replace('<br /><br />BILLING', '<br />2026-12-08 us: confirmed the $350 is for whitelisting only, the October reel is paid.<br /><br />BILLING');
  assert.equal(openBrandQuestion(answered), '');
  const team = bd105.replace('<br /><br />BILLING', "<br />2026-12-08 Duncan's team: confirmed it is the whitelisting rate.<br /><br />BILLING");
  assert.equal(openBrandQuestion(team), '');
});

test('a plain rate ask we quoted on, or no history, is not open', () => {
  assert.equal(openBrandQuestion("HISTORY:<br />2026-12-04 brand: asked for the rate.<br />2026-12-06 us: quoted $350.<br />OPEN NOW: Waiting on brand"), '');
  assert.equal(openBrandQuestion("HISTORY:<br />2026-12-04 brand: sent the brief.<br />OPEN NOW: We owe: script"), '');
  assert.equal(openBrandQuestion(''), '');
});

test('the follow-up note tells the writer to answer first, and draft() passes it on Follow-ups', () => {
  const n = followUpAnswerNote('2026-12-06 brand: asked whether X or Y.');
  assert.match(n, /asked whether X or Y/);
  assert.match(n, /answering it/);
  const src = readFileSync(new URL('../lib/heartbeat.js', import.meta.url), 'utf8');
  assert.match(src, /kind === 'Follow-up' \? openBrandQuestion\(deal\.memory\)/);
});
