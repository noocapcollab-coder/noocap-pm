// Bug hunter (Dec 17): SpeakOn AI x Chris kept the Nov 11 "Chris is at Adobe MAX" Posting Hold after Cassie approved
// video 2 to publish on Dec 15, so when the card went Posted on Dec 17 the heartbeat sent "Don't post yet" to #pm.
// A publish approval dated after the hold ends it: the heartbeat clears the hold instead of warning, and the inbox treats
// a video approval in the brand's email as the go-ahead unless that same email sets a new hold.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.PAYMENT_KEYS_SECRET = process.env.PAYMENT_KEYS_SECRET || 'test-secret';

const speakOnMemory = 'AGREED: $950 per video, 2 videos.<br /><br />HISTORY:<br />2026-11-25 brand approved script and spelling of SpeakOn.<br />2026-12-09 us sent revised video draft.<br />2026-12-15 brand approved video to publish, provided tracking link and CTA, and requested live links and ad codes.<br />2026-12-17 brand followed up asking for updates.<br /><br />OPEN NOW: We owe: the live links and ad codes for video 2.';

test('a publish approval after the hold lifts it (SpeakOn AI x Chris, Dec 17)', async () => {
  const { holdLiftedByApproval } = await import('../lib/heartbeat.js');
  assert.equal(holdLiftedByApproval({ postingHold: 'Chris is at Adobe MAX', postingHoldSince: '2026-11-11', memory: speakOnMemory }), '2026-12-15');
});

test('an approval on the same day as the hold, or before it, keeps the hold', async () => {
  const { holdLiftedByApproval } = await import('../lib/heartbeat.js');
  const mem = 'HISTORY:\n2026-12-10 brand approved the video to publish but asked us not to post until the launch on Jan 5.\n2026-12-12 brand sent the launch date.';
  assert.equal(holdLiftedByApproval({ postingHold: 'launch Jan 5', postingHoldSince: '2026-12-10', memory: mem }), null);
  assert.equal(holdLiftedByApproval({ postingHold: 'launch Jan 5', postingHoldSince: '2026-12-11', memory: mem }), null);
});

test('script approvals and plain replies after the hold do not lift it', async () => {
  const { holdLiftedByApproval } = await import('../lib/heartbeat.js');
  const mem = 'HISTORY:\n2026-11-25 brand approved script.\n2026-12-02 brand asked when the first draft comes.\n2026-12-05 us sent first video draft.';
  assert.equal(holdLiftedByApproval({ postingHold: 'launch delayed', postingHoldSince: '2026-11-11', memory: mem }), null);
  assert.equal(holdLiftedByApproval({ postingHold: 'x', postingHoldSince: '', memory: speakOnMemory }), null);
});

test('the heartbeat clears a lifted hold before any "Don\'t post yet" alert, and the inbox reads a video approval as the go-ahead', () => {
  const hb = readFileSync(new URL('../lib/heartbeat.js', import.meta.url), 'utf8');
  const fn = hb.slice(hb.indexOf('async function watchPostingHold'));
  assert.ok(fn.indexOf('holdLiftedByApproval(deal)') > -1 && fn.indexOf('holdLiftedByApproval(deal)') < fn.indexOf("Don't post yet"));
  const inbox = readFileSync(new URL('../lib/inbox.js', import.meta.url), 'utf8');
  assert.match(inbox, /deal\.postingHold && !x\.posting_hold && \(\(x\.event === 'video_feedback' && x\.video_approved\) \|\| x\.also_video_approved\)\) x\.posting_cleared = true/);
  assert.ok(inbox.indexOf('x.posting_cleared = true') < inbox.indexOf('if (fromBrand && x.posting_cleared && deal.postingHold)'));
});
