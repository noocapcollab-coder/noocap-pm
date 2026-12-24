// Bug hunter Dec 24 night: GeeLark x Brad's "Thank you! :)" after our script_changes_ack re-pinged the writer with the
// old notes and sent the card back to 4.8 again. A thanks-only brand email is "no new script changes".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { thanksOnly } from '../lib/inbox.js';

test('thanks-only brand emails carry no notes', () => {
  assert.equal(thanksOnly('Thank you! :)\n\nOn Wed, Dec 24, 2026 at 6:30 AM Brad\'s Team <x@y.com> wrote:\n> We passed your notes to our writer'), true);
  assert.equal(thanksOnly('Hi team,\nThanks so much, noted!\n\nBest,\nAmy Chen\nGeeLark | +1 555 0100'), true);
  assert.equal(thanksOnly('Thank you!'), true);
});

test('anything with real content is not thanks-only', () => {
  assert.equal(thanksOnly('Thanks! One more thing: please change the hook to mention the free trial.'), false);
  assert.equal(thanksOnly('Thank you, when will the revised script be ready?'), false);
  assert.equal(thanksOnly('Thanks, see comments in the doc https://docs.google.com/d/abc'), false);
  assert.equal(thanksOnly('Thank you!', [{ filename: 'notes.pdf' }]), false);
  assert.equal(thanksOnly('Thank you! :)', [{ filename: 'old.pdf', nameOnly: true }]), true);
  assert.equal(thanksOnly('Great, approved, go ahead and film'), false);
  assert.equal(thanksOnly(''), false);
});

test('the script_changes handler stops on a thanks-only brand email', () => {
  const src = readFileSync(new URL('../lib/inbox.js', import.meta.url), 'utf8');
  const block = src.slice(src.indexOf("case 'script_changes': {"), src.indexOf("case 'video_feedback': {"));
  assert.match(block, /thanksOnly\(email\.text, email\.attachments\)/);
  assert.ok(block.indexOf('thanksOnly(') < block.indexOf('discord('), 'guard runs before the writer ping');
});
