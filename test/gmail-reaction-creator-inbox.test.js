// System check Dec 17 morning: Skye's Gmail emoji reaction on the Asana x Lindsay thread ("🙌 Skye Flory reacted via
// Gmail <link>") has words, so it set "Waiting on us" and reached Harsh's Needs-you list on WhatsApp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creatorInboxNextAction } from '../lib/leads.js';

test('a Gmail reaction notice in the creator inbox leaves the deal alone', () => {
  const text = '🙌\n\nSkye Flory reacted via Gmail\n<https://www.google.com/gmail/about/?utm_campaign=emojireactionemail#app>\n\nOn Wed, Dec 16, 2026 at 6:39 AM collab <collab@automateaiconsulting.com>\nwrote:';
  assert.deepEqual(creatorInboxNextAction({ brand: 'Asana', creator: 'Lindsay', at: '2026-12-16T14:48:00Z', text }), { needsCheck: false, nextAction: null });
});

test('a real brand email in the creator inbox still reaches us', () => {
  const r = creatorInboxNextAction({ brand: 'Asana', creator: 'Lindsay', at: '2026-12-16T14:48:00Z', text: 'No problem - here you go! If you can let me know by tomorrow, that would be great' });
  assert.equal(r.needsCheck, true);
  assert.match(r.nextAction, /^Waiting on us: Asana wrote/);
});
