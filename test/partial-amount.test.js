import test from 'node:test';
import assert from 'node:assert/strict';
import { partialAmount } from '../lib/invoicing.js';

// Harsh, Dec 7: CapCut x Lindsay auto-drafted at $3,000 when $2,000 was due
test('an Invoice Amount below the fee is what the first full-fee invoice bills', () => {
  assert.equal(partialAmount({ invoiceAmount: 2000, finalRate: 3000 }, [], { part: 'final', pct: 100 }), 2000);
  assert.equal(partialAmount({ invoiceAmount: 3000, finalRate: 3000 }, [], { part: 'final', pct: 100 }), undefined);
  assert.equal(partialAmount({ invoiceAmount: 2000, finalRate: 3000 }, [{ part: 'extra' }], { part: 'final', pct: 100 }), undefined);
  assert.equal(partialAmount({ invoiceAmount: 500, finalRate: 1000 }, [], { part: 'final', pct: 50 }), undefined);
  assert.equal(partialAmount({ finalRate: 3000 }, [], { part: 'final', pct: 100 }), undefined);
});
