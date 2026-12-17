// Bug hunter Dec 17: the test bank kept scoring asana-lindsay-gmail-reaction-dec16 "not fixed yet" because the reader
// still read Skye's "🙌 reacted via Gmail" notice as brand_reply; d63fa94 only guarded the creator-inbox Next Action.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reactionNotSkipped } from '../lib/inbox.js';

const text = '🙌\n\nSkye Flory reacted via Gmail\nhttps://www.google.com/gmail/about/?utm_source=gmail-in-product&utm_medium=et&utm_campaign=emojireactionemail#app\n\nOn Wed, Dec 16, 2026 at 6:39 AM collab collab@automateaiconsulting.com\nwrote:';

test('a Gmail reaction notice read as brand_reply is skipped like not_relevant', () => {
  const x = reactionNotSkipped({ event: 'brand_reply', needs_reply: true, confidence: 'high' }, { text });
  assert.equal(x.event, 'not_relevant');
  assert.equal(x.needs_reply, false);
});

test('a real brand email that quotes an old reaction notice is left alone', () => {
  const t = 'Hi, can you share the live link today?\n\nOn Wed, Dec 16, 2026 at 6:39 AM collab wrote:\n> Skye Flory reacted via Gmail';
  assert.equal(reactionNotSkipped({ event: 'brand_reply' }, { text: t }).event, 'brand_reply');
});

