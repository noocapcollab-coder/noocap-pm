import test from 'node:test';
import assert from 'node:assert/strict';

test('a deal noted as a duplicate of another is not counted as money (Topview BD-95, Dec 18)', async () => {
  const { isDuplicateDeal } = await import('../lib/revenue.js');
  assert.equal(isDuplicateDeal({ Notes: 'Rate $1,500. DUPLICATE of BD-94 (same thread, same single video): system check, Nov 21. Keep this one paused' }), true);
  assert.equal(isDuplicateDeal({ Notes: 'Rate $1,500 agreed by Topview (Su Wern, Nov 20). Post by Nov 28.' }), false);
  assert.equal(isDuplicateDeal({ 'Agent Notes': 'duplicate of BD-12' }), true);
});
