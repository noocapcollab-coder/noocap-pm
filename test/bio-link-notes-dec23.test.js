import test from 'node:test';
import assert from 'node:assert/strict';
import { bioLinkNotes } from '../lib/inbox.js';

test("a brand's bio link always reaches the card's Brand Notes (KooKo AI x Valeri, Dec 23)", () => {
  const mail = `Hi dear,\n\nThe video is good to go! We hope you can post the video today or tomorrow.\nBio link: https://kooko.onelink.me/E5uI/ow838xlb\nIMPORTANT:\n1. Please add this link to the bio of all the platforms you post on.\n2. DON'T add the link to your link tree, please add it directly to your bio.`;
  assert.deepEqual(bioLinkNotes(mail, ['No other new video posted within 24 hours']), [
    'Bio link: https://kooko.onelink.me/E5uI/ow838xlb',
    'Add the link to the bio of every platform the video is posted on',
    'Put the link directly in the bio, not in a link tree (Linktree)',
  ]);
  assert.deepEqual(bioLinkNotes(mail, ['Bio link: https://kooko.onelink.me/E5uI/ow838xlb', 'add it to the bio of all platforms, not your link tree']), []);
  assert.deepEqual(bioLinkNotes('Your unique tracking link: https://lumalabs.ai/lindsay-ai\nAdd your tracking link to your Instagram bio and keep it there for 7 consecutive days.'), ['Tracking link: https://lumalabs.ai/lindsay-ai', 'Keep the link in the bio for 7 days']);
  assert.deepEqual(bioLinkNotes('Thanks, the cut looks great.'), []);
});
