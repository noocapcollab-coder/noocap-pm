import test from 'node:test';
import assert from 'node:assert/strict';
import { publishMemo } from '../lib/invoicing.js';

test('the invoice memo carries publishing date, account and link (ViralVibe requirements, Dec 14)', () => {
  const m = publishMemo({ creator: 'Chris', postedLinks: 'Instagram (published 2026-11-18): [https://www.instagram.com/reel/Df4YSJ_B3z2/](https://www.instagram.com/reel/Df4YSJ_B3z2/)' });
  assert.match(m, /Publishing date: November 18, 2026/);
  assert.match(m, /Publishing account: https:\/\/www\.instagram\.com\/thechriscordero\//);
  assert.match(m, /Publishing link: https:\/\/www\.instagram\.com\/reel\/Df4YSJ_B3z2\//);
});
test('date from the card when the links carry none; nothing without a link', () => {
  const m = publishMemo({ creator: 'Chris', postedLinks: 'Reel: https://www.instagram.com/reel/DhIPmnnin0t/\nStory: https://www.instagram.com/stories/thechriscordero/4056545224620193317' }, '2026-12-19');
  assert.match(m, /December 19, 2026/);
  assert.match(m, /Publishing links: /);
  assert.equal(publishMemo({ creator: 'Chris', postedLinks: '' }), '');
});
