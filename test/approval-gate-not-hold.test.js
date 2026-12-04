// Squarespace x Duncan, Dec 4 01:19 UTC: Gabbie acknowledged the script and said approval comes by Mon 12/7, "do not film
// until approved". That is the normal approval gate every deal has (we never film before the script is approved), yet
// the reader set on_hold, so the deal went to "On hold (brand)", #pm got a ⏸️ "brand asked us to hold the work" alert
// next to the 🙋 ask and the ⏰ deadline (rule 11, rule 36), and the heartbeat's on-hold branch would check in with a
// "they asked us to pause" note. Rule 36: hold alerts only when the brand asked us to pause.
import test from 'node:test';
import assert from 'node:assert/strict';
import { approvalGateOnly } from '../lib/inbox.js';

test('"do not film until approved" is the approval gate, not a hold', () => {
  assert.equal(approvalGateOnly('Script approval from Squarespace by Mon 12/7; do not film until approved'), true);
  assert.equal(approvalGateOnly('Thanks for the script! We will share feedback by Monday 12/7. Please don\'t start filming until the script is approved by the client.'), true);
  assert.equal(approvalGateOnly('Please hold off on filming until we approve the script.'), true);
});

test('a real pause is still a hold', () => {
  assert.equal(approvalGateOnly('Please pause the scripting for now, we are waiting for the brand to confirm the budget.'), false);
  assert.equal(approvalGateOnly('Let\'s put the project on hold until the client confirms the clause. Do not film until approved.'), false);
  assert.equal(approvalGateOnly('Please stop work on this for now.'), false);
  assert.equal(approvalGateOnly(''), false);
});
