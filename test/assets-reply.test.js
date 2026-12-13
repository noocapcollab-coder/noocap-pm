import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assetAsk, coverText, assetLines, whatList, missedAssetAsk } from '../lib/assetsreply.js';
import { fillTemplate, ASSETS_FALLBACK } from '../lib/replytemplates.js';

test('spots an ask for the title, thumbnail, caption or description', () => {
  assert.deepEqual(assetAsk('Hi Team,\n\nCould you share the thumbnail and title for this video?\n\nBest,\nCassie'), ['title', 'thumbnail']);
  assert.deepEqual(assetAsk('Please send over the second draft and cover title for review.'), ['title', 'thumbnail']);
  assert.deepEqual(assetAsk('Can you send the caption and description?'), ['caption', 'description']);
  assert.deepEqual(assetAsk("What's the title going to be?"), ['title']);
});

test('change notes about them are not an ask', () => {
  for (const t of ['Please change the title to something shorter', 'The thumbnail looks off, please fix the colors', 'Looks great, approved!', 'Can you make the caption shorter?']) assert.deepEqual(assetAsk(t), [], t);
});

const card = { properties: {
  'YT Title': { type: 'rich_text', rich_text: [{ plain_text: 'Turn Every Call Into Notion Notes With SpeakON' }] },
  'Cover Title': { type: 'rich_text', rich_text: [{ plain_text: 'Turn every call into \\[notion\\] notes' }] },
  Cover: { type: 'files', files: [{ name: 'COVER.jpg', file: { url: 'https://x/COVER.jpg' } }] },
} };

test('the SpeakOn reply comes from the card, word for word', () => {
  assert.equal(coverText('Turn every call into \\[notion\\] notes'), 'Turn every call into Notion notes');
  const { lines, missing } = assetLines(card, ['title', 'thumbnail']);
  assert.deepEqual(missing, []);
  assert.deepEqual(lines, ['Title: Turn Every Call Into Notion Notes With SpeakON', 'Thumbnail: attached (the text on it reads "Turn every call into Notion notes")']);
  const body = fillTemplate(ASSETS_FALLBACK, { from: 'heduodd@gmail.com', deal: { creator: 'Chris' }, text: 'Could you share the thumbnail and title?\n\nBest,\nCassie' })
    .replace('{what}', `are ${whatList(['title', 'thumbnail'])}`).replace('{assets}', lines.join('\n\n'));
  assert.match(body, /^Hi Cassie,\n\nHere are the title and thumbnail for the video:\n\nTitle: Turn Every Call Into Notion Notes With SpeakON\n\nThumbnail: attached/);
  assert.match(body, /Best,\nChris's Team$/);
});

test('nothing goes when the card lacks what was asked', () => {
  assert.deepEqual(assetLines({ properties: {} }, ['title', 'thumbnail']).missing, ['title', 'thumbnail']);
  assert.deepEqual(assetLines(card, ['caption']).missing, ['caption']);
});

test('a missed ask is found in the deal history, and only until it is answered', () => {
  const now = Date.parse('2026-12-14T00:00:00Z');
  const t = "📨 2026-12-09 · brand (\"Cassie\" \\<heduodd@gmail.com>) · Re: SpeakOn<br />Hi Team,<br /><br />Could you share the thumbnail and title for this video?<br /><br />Best,<br />Cassie<br /><br />发件人: noocap collab\n\n📨 2026-12-09 · us (NOOCAP) · Re: SpeakOn<br />Hi Cassie,<br /><br />Thanks for following up. Our editor is working through your feedback.<br /><br />Best,<br />Chris's Team";
  const m = missedAssetAsk(t, now);
  assert.deepEqual(m.want, ['title', 'thumbnail']);
  assert.equal(missedAssetAsk(t + "\n\n📨 2026-12-14 · us (NOOCAP) · Re: SpeakOn<br />Hi Cassie,<br /><br />Title: X<br /><br />Thumbnail: attached", now), null);
  assert.equal(missedAssetAsk(t, Date.parse('2026-12-25T00:00:00Z')), null);
});

test('a "looking forward" email after the ask does not hide it (SpeakOn AI x Chris, Dec 9-11)', () => {
  const t = [
    "📨 2026-12-09 · brand (\"Cassie\" <heduodd@gmail.com>) · Re: SpeakOn<br />Hi Team,<br /><br />Could you share the thumbnail and title for this video?<br /><br />Best,<br />Cassie",
    "📨 2026-12-09 · us (NOOCAP) · Re: SpeakOn<br />Hi Cassie,<br /><br />Our editor is working through your feedback and you'll have the revised cut within 1 to 2 working days.",
    "📨 2026-12-11 · brand (\"Cassie\" <heduodd@gmail.com>) · Re: SpeakOn<br />Hi Team,<br /><br />Looking forward about it!<br /><br />Best,<br />Cassie<br />发件人: noocap collab",
  ].join('\n\n');
  const m = missedAssetAsk(t, Date.parse('2026-12-14T00:00:00Z'));
  assert.equal(m.date, '2026-12-09');
  assert.deepEqual(m.want, ['title', 'thumbnail']);
});
