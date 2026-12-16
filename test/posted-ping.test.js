import test from 'node:test';
import assert from 'node:assert/strict';
import { isNewlyPosted, postedMessage } from '../lib/postedping.js';

test('only a real move into 12- Posted pings #manychat', () => {
  assert.equal(isNewlyPosted('10- To Post', '12- Posted'), true);
  assert.equal(isNewlyPosted('12- Posted', '12- Posted'), false);
  assert.equal(isNewlyPosted('(first seen)', '12- Posted'), false);
  assert.equal(isNewlyPosted('', '12- Posted'), false);
  assert.equal(isNewlyPosted('10- To Post', '11- Ready'), false);
});

test('the message carries the link, creator, time and keyword like the editors wrote it (Harsh, Dec 16)', () => {
  const page = { url: 'https://www.notion.so/abc', properties: {
    Video: { type: 'title', title: [{ plain_text: '5 FREE GITHUB REPO' }] },
    Caption: { type: 'rich_text', rich_text: [{ plain_text: 'Five repos...\nComment REPOS and I will send them' }] },
    'Lead Magnet': { type: 'url', url: 'https://getguides.vercel.app/david/repos' },
  } };
  const m = postedMessage(page, 'David Iya', new Date('2026-12-16T11:08:00Z'));
  assert.match(m, /Posted: 5 FREE GITHUB REPO/);
  assert.match(m, /https:\/\/www\.notion\.so\/abc/);
  assert.match(m, /Creator-David Iya/);
  assert.match(m, /Time-04:38 PM/);
  assert.match(m, /Keyword-REPOS/);
  assert.match(m, /Lead magnet-https:\/\/getguides/);
});
