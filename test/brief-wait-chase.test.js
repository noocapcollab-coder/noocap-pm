import test from 'node:test';
import assert from 'node:assert/strict';
import { memoryOwesUs } from '../lib/heartbeat.js';

// Harsh, Dec 7: Renoise x Chris, "We owe: script" kept the final-brief chase from ever going out
test('a stale "we owe: script" does not block chasing a brief the brand owes', () => {
  const mem = 'AGREED: Rate USD 1,000<br /><br />BILLING: not yet<br /><br />OPEN NOW: We owe: script.';
  assert.equal(memoryOwesUs(mem, "Waiting for Renoise's final December brief. No script yet."), false);
  assert.equal(memoryOwesUs(mem, 'The script writer writing the script'), true);
  assert.equal(memoryOwesUs('OPEN NOW: We owe: the ad code.', 'Waiting for the brief'), true);
});
