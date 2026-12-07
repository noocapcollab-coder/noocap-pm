import test from 'node:test';
import assert from 'node:assert/strict';
import { HeldForHarsh, logLevel } from '../lib/unanswered.js';

// Bug hunter Dec 7: "Harsh was already asked on WhatsApp" (ElevenLabs, Octo Browser, HoneyBook) showed up as runtime
// errors every run because deliberate hand-offs to Harsh were logged with console.error.
test('a brand email left to Harsh on purpose logs as info, a real failure still as an error', () => {
  assert.equal(logLevel(new HeldForHarsh('Harsh was already asked on WhatsApp, his answer drafts the email')), 'log');
  assert.equal(logLevel(new Error('Notion 502')), 'error');
  assert.equal(logLevel(new TypeError("Cannot read properties of undefined (reading 'id')")), 'error');
});
