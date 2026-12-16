import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanExtraFields } from '../lib/invoicing.js';

test('brand-asked invoice lines are trimmed to Stripe limits and empties dropped', () => {
  const out = cleanExtraFields([{ name: 'Publishing date', value: 'November 18, 2026' }, { name: '', value: 'x' }, { name: 'Payee', value: 'a'.repeat(200) }, null]);
  assert.equal(out.length, 2);
  assert.equal(out[1].value.length, 140);
  assert.deepEqual(cleanExtraFields('nope'), []);
});
