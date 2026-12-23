import test from 'node:test';
import assert from 'node:assert/strict';
import { workingMonth } from '../lib/briefs.js';

test("a new card goes into the month tab the team's newest cards use (GeeLark x Brad, Dec 23)", () => {
  assert.equal(workingMonth(['SEPTEMBER', 'SEPTEMBER', 'MAY']), 'SEPTEMBER');
  assert.equal(workingMonth(['NOV-DEC', 'OCT-NOV']), 'NOV-DEC');
  assert.equal(workingMonth([]), null);
});
