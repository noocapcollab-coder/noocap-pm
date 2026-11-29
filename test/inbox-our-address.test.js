// Bug hunter, Nov 29: GitHub's "[noocapcollab-coder/noocap-dm] Run failed" emails were filed as our own replies
// because the sender's display name holds "noocapcollab".
import test from 'node:test';
import assert from 'node:assert/strict';
import { ourAddress } from '../lib/inbox.js';

test('our inbox is known by its address, not a display name', () => {
  assert.equal(ourAddress('noocapcollab-coder <notifications@github.com>'), false);
  assert.equal(ourAddress('"noocapcollab-coder" <noreply@github.com>'), false);
  assert.equal(ourAddress('NOOCAP <noocapcollab@gmail.com>'), true);
  assert.equal(ourAddress('noocapcollab@gmail.com'), true);
  assert.equal(ourAddress('Mia <mia@capcut.com>'), false);
});
