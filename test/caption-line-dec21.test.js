import test from 'node:test';
import assert from 'node:assert/strict';
import { captionAddition, withCaptionLine, captionReplyBody, assetAsk } from '../lib/assetsreply.js';

const kooko = `Hi dear,

We've reviewed the video and it looks excellent! Please also send me the cover and caption for review

Two things to note:
1. DON'T show KOOKO in your cover
2. Our New Year campaign is now live. Please include the following promotion in your caption (feel free to rephrase in your own words):

KOOKO is having their biggest New Year deal — up to 65% off the annual plan, Tap the link in my bio to grab it before it's gone!



Best,
Sophia`;

test('the brand caption wording is picked up (KooKo AI x Valeri, Dec 21)', () => {
  assert.match(captionAddition(kooko), /^KOOKO is having their biggest New Year deal .* gone!$/);
  assert.deepEqual(assetAsk(kooko), ['thumbnail', 'caption']);
  assert.equal(captionAddition('Please also send me the cover and caption for review'), null);
  assert.equal(captionAddition('Add this to the caption: Use code SAVE20 for 20% off'), 'Use code SAVE20 for 20% off');
});
test('the line goes above the sponsor line and hashtags, once', () => {
  const cap = 'Hook line\n\nBody\n\nThis video is sponsored by KooKo.\n\n#ad #KOOKOAI';
  const line = captionAddition(kooko);
  const next = withCaptionLine(cap, line);
  assert.match(next, /Body\n\nKOOKO is having their biggest New Year deal, up to 65%.*\n\nThis video is sponsored/s);
  assert.equal(withCaptionLine(next, line), null);
  assert.equal(withCaptionLine('', 'Use code X'), 'Use code X');
});
test('the reply carries the caption and promises the cover only when asked', () => {
  assert.match(captionReplyBody('CAP', { coverToFollow: true }), /Here is the caption.*\n\nCAP\n\nWe're making the new cover/s);
  assert.doesNotMatch(captionReplyBody('CAP'), /cover/);
});
