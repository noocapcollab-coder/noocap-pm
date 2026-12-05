import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEMPLATE_KEYS } from '../lib/replytemplates.js';

// Harsh, Dec 5 (Luma AI x Lindsay): a first brief got no reply
test('brief_received_ack exists and is sent after a brief is filed', () => {
  assert.ok(TEMPLATE_KEYS.includes('brief_received_ack'));
  const src = readFileSync(new URL('../lib/inbox.js', import.meta.url), 'utf8');
  assert.match(src, /r\?\.action === 'filed' && x\.from_role === 'brand' && !x\.needs_our_info/);
  assert.match(src, /template: 'brief_received_ack'/);
});
