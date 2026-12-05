import test from 'node:test';
import assert from 'node:assert/strict';
import { rowEditorFor } from '../lib/trackersync.js';

// Harsh, Dec 5 (Apple Design x Suleiman): card on PRABAL, row on PRATEEK, approval went to Prateek
test('a card editor maps to the EDIT TRACKER option', () => {
  assert.equal(rowEditorFor('PRABAL'), 'Prabal');
  assert.equal(rowEditorFor('PRATEEK'), 'PRATEEK');
  assert.equal(rowEditorFor('sumith'), 'Sumith');
  assert.equal(rowEditorFor(''), null);
  assert.equal(rowEditorFor('Nobody'), null);
});
