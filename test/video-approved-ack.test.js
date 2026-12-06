import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEMPLATE_KEYS } from '../lib/replytemplates.js';

// Harsh, Dec 4 (Upfluence x Duncan video 2): an approved cut got no reply
test('video_approved_ack exists and is sent on a video approval', () => {
  assert.ok(TEMPLATE_KEYS.includes('video_approved_ack'));
  const src = readFileSync(new URL('../lib/inbox.js', import.meta.url), 'utf8');
  assert.match(src, /x\.video_approved && fromBrand && !x\.needs_our_info\) \{\s*\n\s*try \{ did \+= ` · \$\{await templateReply\(email, deal, \{ \.\.\.x, template: \(await billingKnownOrAsked\(deal\)\) \? 'video_approved_ack' : 'billing_on_approval' \}\)\}`/);
});
