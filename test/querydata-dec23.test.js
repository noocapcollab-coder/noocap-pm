import test from 'node:test';
import assert from 'node:assert/strict';
import { tableId, toFilter } from '../lib/querydata.js';
import { worthLearning } from '../lib/autolearn.js';

test('query_data finds tables and creator boards by loose names', () => {
  assert.equal(tableId('deals'), '70d26268-6d57-4d45-abf7-a599c6f8e0f4');
  assert.equal(tableId('Brand Deals'), '70d26268-6d57-4d45-abf7-a599c6f8e0f4');
  assert.equal(tableId('outbox'), '12116e41-602e-431f-9907-3154545889ab');
  assert.equal(tableId('lindsay'), '301508e9-9dda-811b-83c7-000b46be09b1');
  assert.equal(tableId('nonsense'), null);
});

test('query_data turns loose filters into Notion filters by field type', () => {
  const schema = { 'Paid Date': { type: 'date' }, Creator: { type: 'select' }, 'Brand Name': { type: 'title' }, Paused: { type: 'checkbox' } };
  assert.deepEqual(toFilter({ field: 'paid date', on_or_after: '2026-12-01' }, schema), [{ property: 'Paid Date', date: { on_or_after: '2026-12-01' } }]);
  assert.deepEqual(toFilter({ field: 'creator', equals: 'Chris' }, schema), [{ property: 'Creator', select: { equals: 'Chris' } }]);
  assert.deepEqual(toFilter({ field: 'brand', contains: 'Honey' }, schema), [{ property: 'Brand Name', title: { contains: 'Honey' } }]);
  assert.deepEqual(toFilter({ field: 'paused', equals: 'yes' }, schema), [{ property: 'Paused', checkbox: { equals: true } }]);
  assert.equal(toFilter({ field: 'nope', equals: 'x' }, schema), null);
});

test('the learning pass skips greetings and bare links', () => {
  assert.ok(!worthLearning('hi'));
  assert.ok(!worthLearning('https://instagram.com/reel/abc'));
  assert.ok(worthLearning('The script writer writes all of Duncan\'s scripts from now on'));
});
