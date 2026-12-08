import test from 'node:test';
import assert from 'node:assert/strict';
import { lastSentKind, scriptCutSplit } from '../lib/verify.js';
import { notesOnCut } from '../lib/inbox.js';
import { readFileSync } from 'node:fs';

// CapCut x Chris, Dec 8: the deal was Invoiced (videos 1 and 2), video 3's script went out on Dec 7, and Mia's script
// notes were held because the readers split between video_feedback and script_changes
const transcript = [
  '📨 2026-11-23 · us (NOOCAP) · Re: Paid Collaboration\nHi Mia,\n\nHere is the first draft video for review:\n\nhttps://f.io/s2JZdQMb',
  '📨 2026-12-05 · brand ("Mia Brown" <mia.brown@growmaxvalue.com>) · Re: Paid Collaboration\nHello, we have completed your payment.',
  '📨 2026-12-07 · us (NOOCAP) · Re: Paid Collaboration\nHi Mia,\n\nPlease find the revised script for the third video attached.\n[attached: CapCut_Chris_3_Script.pdf]',
  '📨 2026-12-08 · brand ("Mia Brown" <mia.brown@growmaxvalue.com>) · Re: Paid Collaboration\nHello, here are our revision comments: 1. Hook opening line: "ChatGPT can edit your videos now" Please do not start with ChatGPT directly.',
  '📨 2026-12-08 · us (NOOCAP) · Re: Paid Collaboration\nHey,\n\nHere\'s\n\nUser ID\n7676360876761269265\n\nThank you',
].join('\n\n');

test('the last thing sent was the script, our UID reply after it does not count', () => {
  assert.equal(lastSentKind(transcript), 'script');
});

test('a cut link sent last reads as a cut', () => {
  assert.equal(lastSentKind(transcript.split('📨 2026-12-07')[0]), 'cut');
  assert.equal(lastSentKind(''), '');
});

test('a quoted earlier message under our reply does not decide it', () => {
  const t = '📨 2026-12-09 · us (NOOCAP) · Re: x\nHere is the revised script attached.\n\nOn Tue, Dec 8, 2026 at 12:27 PM Mia wrote: https://f.io/abc';
  assert.equal(lastSentKind(t), 'script');
});

test('a script-vs-cut split on the right deal is settled by what went out last', () => {
  assert.equal(scriptCutSplit({ event: 'video_feedback' }, { agree: false, rightEvent: 'script_changes' }, 'script'), 'script_changes');
  assert.equal(scriptCutSplit({ event: 'script_changes' }, { agree: false, rightEvent: 'video_feedback' }, 'cut'), 'video_feedback');
  assert.equal(scriptCutSplit({ event: 'video_feedback' }, { agree: false, rightEvent: 'script_changes', wrongDeal: true }, 'script'), null);
  assert.equal(scriptCutSplit({ event: 'video_feedback' }, { agree: false, rightEvent: 'brand_reply' }, 'script'), null);
  assert.equal(scriptCutSplit({ event: 'video_feedback' }, { agree: false, rightEvent: 'script_changes' }, ''), null);
});

test('Mia\'s notes quote "edit your videos", which notesOnCut reads as cut notes, so the new check does not use it', () => {
  assert.equal(notesOnCut('Hook opening line: "ChatGPT can edit your videos now". Please do not start with ChatGPT directly.'), true);
  const src = readFileSync(new URL('../lib/inbox.js', import.meta.url), 'utf8');
  assert.match(src, /lastSentKind\(await readTranscript\(deal\.id/);
  assert.match(src, /const settled = V\.scriptCutSplit\(x, v, V\.lastSentKind\(convo\)\)/);
  assert.ok(src.indexOf('lastSentKind(await readTranscript') < src.indexOf('const held = await secondReadGate({ email, x, deal, who, usage, cost })'));
});
