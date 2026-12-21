import test from 'node:test';
import assert from 'node:assert/strict';
import { siblingBilling } from '../lib/invoicing.js';

test('billing details given on an earlier deal by the same contact are reused (Luma AI x Lindsay #2)', () => {
  const b = JSON.stringify({ company_name: 'NJ Agency', email: 'upendra@njagency.co', at: '2026-11-28' });
  const deals = [{ id: 'old', brandEmail: 'upendra@njagency.co', billing: b }, { id: 'new', brandEmail: 'Upendra@njagency.co', billing: '' }];
  assert.equal(siblingBilling(deals[1], deals), b);
  assert.equal(siblingBilling(deals[0], deals), null);
  assert.equal(siblingBilling({ id: 'x', brandEmail: 'someone@else.co', billing: '' }, deals), null);
});
