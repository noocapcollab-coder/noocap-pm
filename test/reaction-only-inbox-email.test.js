import test from 'node:test';
import assert from 'node:assert/strict';
import { creatorInboxNextAction } from '../lib/leads.js';

// Luma AI x Chris, Dec 9: Upendra answered our script-approved ack with "❤️" in Chris's inbox and the deal's Next Action
// became "Waiting on us: Luma AI wrote ... ❤️" (night system check).
test('a reaction alone leaves the deal as it is', () => {
  for (const t of ['❤️', '🤝', ' 👍🙏 ', '']) {
    const r = creatorInboxNextAction({ brand: 'Luma AI', creator: 'Chris', at: '2026-12-09T17:06:00Z', text: t });
    assert.equal(r.needsCheck, false);
    assert.equal(r.nextAction, null);
  }
});

test('words still hand the email to Harsh', () => {
  const r = creatorInboxNextAction({ brand: 'Luma AI', creator: 'Chris', at: '2026-12-09T17:06:00Z', text: 'Can you share the draft today?' });
  assert.equal(r.needsCheck, true);
  assert.match(r.nextAction, /^Waiting on us: Luma AI wrote in Chris's inbox/);
});
