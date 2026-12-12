// Rule 61, test bank panda-chris-content-when-tool-access-nov18 (never passed; morning check Dec 12): when the email that
// triggers the tool-access ask also asks us something, the access email waits for Harsh instead of sending on its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { toolAccessHold } from '../lib/inbox.js';
import { autoHoldReason } from '../lib/outbox.js';

test('a status question in the approval email holds the access ask', () => {
  const why = toolAccessHold('Hi Chris,\n\nCan you please provide a response? The client approved the script several says ago and they are waiting to receive the content for approval.\n\nBest,\nCamila');
  assert.match(why, /^Needs you: /);
  assert.ok(autoHoldReason({ why, body: 'Hi Camila,' }));
});

test('a plain approval sends on its own', () => {
  assert.equal(toolAccessHold('Hi team,\n\nThe script is approved, please go ahead with filming.\n\nLet us know if you have any questions.\n\nBest,\nRiya'), '');
  assert.equal(toolAccessHold('Approved!\n\nOn Mon, Dec 7, 2026 at 10:00 AM noocap collab <noocapcollab@gmail.com> wrote:\n> Could you approve the script?'), '');
});
