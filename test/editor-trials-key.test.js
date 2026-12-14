import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAuth, checkEditorKey } from '../lib/auth.js';

// Harsh, Dec 15: editors get the Trial reels page only, never the rest of Agency HQ
test('the editors key opens /api/trials only, never the HQ password check', () => {
  const env = { ...process.env };
  process.env.PM_PASSWORD = 'hq-secret';
  process.env.EDITOR_TRIALS_KEY = 'editors-key-123';
  try {
    const editor = { headers: { 'x-editor-key': 'editors-key-123' } };
    assert.equal(checkEditorKey(editor), true);
    assert.equal(checkAuth(editor), false); // every other API stays closed
    assert.equal(checkAuth({ headers: { 'x-pm-key': 'editors-key-123' } }), false);
    assert.equal(checkEditorKey({ headers: { 'x-editor-key': 'wrong' } }), false);
    delete process.env.EDITOR_TRIALS_KEY;
    assert.equal(checkEditorKey(editor), false); // no key set: the link opens nothing
  } finally { process.env = env; }
});

test('only api/trials accepts the editors key', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const users = readdirSync(new URL('../api/', import.meta.url)).filter((f) => readFileSync(new URL('../api/' + f, import.meta.url), 'utf8').includes('checkEditorKey'));
  assert.deepEqual(users, ['trials.js']);
});
