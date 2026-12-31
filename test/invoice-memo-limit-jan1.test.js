import test from 'node:test';
import assert from 'node:assert/strict';
import { publishMemo } from '../lib/invoicing.js';
// Runway x Chris, Jan 1: eight links went over Stripe's 500 characters and the invoice was refused
test('the invoice note always fits Stripe, Instagram links first', () => {
  const l = ['https://www.tiktok.com/@thechriscordero/video/7724621021986262303', 'https://www.facebook.com/reel/1898332131590686', 'https://www.youtube.com/watch?v=TQ3RJG_Z7r0', 'https://www.instagram.com/reel/DhSi_Y6pAHp/', 'https://www.tiktok.com/@thechriscordero/video/7724697192761396494', 'https://www.facebook.com/reel/1506509504778273', 'https://www.youtube.com/watch?v=DxG83kP7HlA', 'https://www.instagram.com/reel/Dhh-p1KhuP0/'];
  const m = publishMemo({ creator: 'Chris', postedLinks: l.join('\n') }, '2026-12-23');
  assert.ok(m.length <= 420); assert.match(m, /DhSi_Y6pAHp/); assert.match(m, /Dhh-p1KhuP0/);
  assert.match(publishMemo({ creator: 'Chris', postedLinks: l[3] }, '2026-12-23'), /Publishing link: https:\/\/www\.instagram/);
});
