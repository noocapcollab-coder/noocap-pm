import { test } from 'node:test';
import assert from 'node:assert/strict';
import { briefFieldText } from '../lib/briefs.js';

// Vmake AI x Lindsay, Dec 8: the brief came as a PDF on a card waiting for it
test('a PDF brief names the file in the Brief field', () => {
  assert.match(briefFieldText([], ['Christmas_Marketing_Brief_en.pdf']), /Christmas_Marketing_Brief_en\.pdf/);
});
test('a brief link goes in the Brief field as is', () => {
  assert.equal(briefFieldText(['https://docs.google.com/document/d/x'], ['a.pdf']), 'https://docs.google.com/document/d/x');
});
test('no link and no file leaves it empty', () => assert.equal(briefFieldText([], []), ''));
