import test from 'node:test';
import assert from 'node:assert/strict';
import { paidQuestion, mergePayments, formatPaid } from '../lib/paidstats.js';

test('payment questions are recognised (Dec 23)', () => {
  assert.ok(paidQuestion('which brand paid yesterday?'));
  assert.ok(paidQuestion('did anyone pay today'));
  assert.ok(paidQuestion('payments received this week?'));
  assert.ok(!paidQuestion('who still owes us money this week?'));
  assert.ok(!paidQuestion('how many videos did we add yesterday'));
});

test('revenue rows win over the deal amount and part payments add up', () => {
  const m = mergePayments([{ brand: 'CapCut', creator: 'Chris', amount: 3000, date: '2026-12-05' }], [{ brand: 'CapCut', creator: 'Chris', amount: 1000, date: '2026-12-05' }, { brand: 'CapCut', creator: 'Chris', amount: 1000, date: '2026-12-05' }]);
  assert.equal(m.length, 1);
  assert.equal(m[0].amount, 2000);
});

test('an empty day still shows the latest payments', () => {
  const t = formatPaid({ from: '2026-12-22', to: '2026-12-22', payments: [], total: 0, recent: [{ brand: 'HoneyBook', creator: 'Chris', amount: 2000, date: '2026-12-23' }] }, 'yesterday');
  assert.match(t, /Nothing was marked paid yesterday/);
  assert.match(t, /HoneyBook\* × Chris: \$2,000 \(2026-12-23\)/);
});
