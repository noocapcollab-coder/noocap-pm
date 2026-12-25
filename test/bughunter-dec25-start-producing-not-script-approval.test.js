import test from 'node:test';
import assert from 'node:assert/strict';
import { approvesScriptIn } from '../lib/inbox.js';

// Rule 123, CapCut x Chris Dec 24: an account/credits notice with "please start producing" approves no script
test('account ready and start producing is not a script approval', () => {
  assert.equal(approvesScriptIn('Hi team, we have applied for the membership and credits for the account. Please start producing the video. Thanks, Mia'), false);
  assert.equal(approvesScriptIn('The account is ready and the credits are loaded, you can start production now.'), false);
});

test('real script approvals still get the thank-you', () => {
  assert.equal(approvesScriptIn('The script is approved, please go ahead and film it.'), true);
  assert.equal(approvesScriptIn('We approve the revised script.'), true);
  assert.equal(approvesScriptIn('Thanks for updating the script, when you record could you say X instead of Y, everything else looks great.'), true);
  assert.equal(approvesScriptIn('Looks good to us, go ahead and film.'), true);
  assert.equal(approvesScriptIn('The second script is approved.'), true);
});
