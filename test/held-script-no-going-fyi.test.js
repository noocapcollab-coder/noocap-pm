import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { goingFyiDue } from '../lib/heartbeat.js';

// Bug hunter, Nov 30: Atoms x Lindsay. The second reader held the revised script as "Needs you" inside createDraft
// (15:15 UTC), yet #pm (and WhatsApp) still got "📝 Script going to Atoms · Lindsay in 30 min ... Reject it in Approvals
// to stop it" next to the "script email to approve" alert, because the heartbeat checked its own why, not the held one.
test('a held script draft gets no "going in 30 min" FYI', () => {
  assert.equal(goingFyiDue({ created: true, held: true }, true, 'Script', 'Revised script. Sends on its own in 30 min unless you reject it.'), false);
  assert.equal(goingFyiDue({ created: true, held: false }, true, 'Script', 'Needs you: no email thread'), false);
  assert.equal(goingFyiDue({ created: true }, false, 'Script', 'x'), false);
  assert.equal(goingFyiDue({ created: true }, true, 'Follow-up', 'x'), false);
  assert.equal(goingFyiDue({ created: true, held: false }, true, 'Script', 'Revised script. Sends on its own in 30 min unless you reject it.'), true);
});

test('createDraft reports whether it held the draft', () => {
  const src = readFileSync(new URL('../lib/outbox.js', import.meta.url), 'utf8');
  assert.match(src, /return \{ created: true, id: page\.id, held: \/\^Needs you\/i\.test\(why \|\| ''\) \};/);
});
