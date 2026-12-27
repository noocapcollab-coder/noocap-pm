// Bug hunter Dec 27: PM LESSONS 'The creator's team handing a deal over is our email, never the brand's' had no code
// guard. LitMedia x Duncan, Dec 26 18:11 UTC: Duncan's team (collab@buildroom.ai, From Side ours) looped noocapcollab
// into Erica's thread and the brief catcher (fileBrief in lib/briefs.js) stamped that email as the deal's Last Brand
// Reply, so the deal read as the brand having written last (rule 127; morning check Dec 27 fixed the row by hand).
import test from 'node:test';
import assert from 'node:assert/strict';
import { briefReplyStamp } from '../lib/briefs.js';

const at = '2026-12-26T18:11:42.000Z';

test("a creator team's loop-in brief is stamped as our reply, never the brand's (LitMedia x Duncan)", () => {
  const s = briefReplyStamp({ from: 'Duncan Team <collab@buildroom.ai>', date: at }, { from_role: 'creator' }, {});
  assert.equal(s[0], 'Last Our Reply');
});

test('a creator domain counts as our side even when the reader calls it the brand', () => {
  assert.equal(briefReplyStamp({ from: 'partnerships@ninjaaitools.com', date: at }, { from_role: 'brand' }, {})[0], 'Last Our Reply');
  assert.equal(briefReplyStamp({ from: 'noocapcollab@gmail.com', date: at }, { from_role: 'noocap' }, {})[0], 'Last Our Reply');
  assert.equal(briefReplyStamp({ from: 'harshkoli201@gmail.com', date: at }, { from_role: 'other' }, {})[0], 'Last Our Reply');
});

test("the brand's own brief email still sets Last Brand Reply", () => {
  const s = briefReplyStamp({ from: 'Erica <erica@litmedia.ai>', date: at }, { from_role: 'brand' }, {});
  assert.equal(s[0], 'Last Brand Reply');
  assert.match(s[1], /^2026-12-2[67]/);
});

test('a brief forwarded on WhatsApp stamps nothing', () => {
  assert.equal(briefReplyStamp({ from: 'erica@litmedia.ai', date: at }, { from_role: 'brand', channel: 'WhatsApp' }, {}), null);
  assert.equal(briefReplyStamp({ from: 'erica@litmedia.ai', date: at }, { from_role: 'brand' }, { channel: 'WhatsApp' }), null);
});
