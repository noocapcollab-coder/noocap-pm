// Dec 14: editors (as noocaptools@gmail.com) replaced the PM's "Hook A" / "Hook B" folders with "HOOK-A" / "HOOK-B", and
// each replaced folder landed in the root of the PM's My Drive. The PM now uses the editors' names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOOK_FOLDERS, sameFolderName } from '../lib/drive.js';

test('the PM makes HOOK-A and HOOK-B, the names the editors use', () => {
  assert.deepEqual(HOOK_FOLDERS, ['HOOK-A', 'HOOK-B']);
});

test('an existing Hook A / HOOK A / hook-a counts as the same folder, so none is made twice', () => {
  for (const old of ['Hook A', 'HOOK A', 'hook-a', 'HOOK-A']) assert.ok(sameFolderName(old, 'HOOK-A'), old);
  assert.ok(sameFolderName('Hook B', 'HOOK-B'));
  assert.ok(!sameFolderName('HOOK-1', 'HOOK-A'));
});
