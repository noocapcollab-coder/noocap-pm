import test from 'node:test';
import assert from 'node:assert/strict';
import { boardOf, cleanTitle, transcriptBlocks } from '../lib/reelintake.js';

test('creator names Pratham types find the right board (Harsh, Dec 16)', () => {
  assert.equal(boardOf('Lindsay'), '301508e9-9dda-811b-83c7-000b46be09b1');
  assert.equal(boardOf('Suleiman'), '425508e9-9dda-8152-bacd-000bcd694d0d');
  assert.equal(boardOf('valerie'), 'f0dbec00-505d-4e16-8e51-b2fcfea21445');
  assert.equal(boardOf('Nobody'), null);
});

test('titles come out in the board style', () => {
  assert.equal(cleanTitle('"5 free GitHub repos"'), '5 FREE GITHUB REPOS');
});

test('a long transcript is split under Notion\'s 2000-character limit and a missing one is flagged', () => {
  const b = transcriptBlocks({ link: 'https://www.instagram.com/reel/X/', caption: 'cap', transcript: 'a'.repeat(4000) });
  const paras = b.filter((x) => x.type === 'paragraph').map((x) => x.paragraph.rich_text.map((r) => r.text.content).join(''));
  assert.ok(paras.every((p) => p.length <= 2000));
  assert.ok(b.some((x) => x.type === 'heading_2'));
  const none = transcriptBlocks({ link: null, caption: null, transcript: '' });
  assert.match(JSON.stringify(none), /could not be read/);
});
