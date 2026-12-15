import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brandNotesVerbatim } from '../lib/inbox.js';
import { checklistItems } from '../lib/editorloop.js';

// Fotor x Chris round 5, Dec 14: Marina's notes reached Prateek reworded and without the 7 Drive links (Harsh, Dec 15)
const email = {
  text: `Hi! All the clips at the beginning of the video need to be replaced. Please check the attached file, where I've edited a sample version for your reference.

Please note that the last two clips in the screenshot below need to switch positions. Also, please use the corresponding clips from the link below.

https://drive.google.com/file/d/1BQUbVaY/view?usp=sharing
https://drive.google.com/file/d/1Ef1Bp7V/view?usp=sharing
[image: image.png]

There's one more issue with the video: the AI avatar clip below currently has no motion graphics (MG) effects at all. Please replace this section with a version that includes clear and noticeable MG elements.

On Mon, Dec 14, 2026 at 8:47 AM Noocap <collab@noocap.com> wrote:
> Here is the revised cut`,
  attachments: [{ filename: 'sample_edit.mp4', mimeType: 'video/mp4' }, { filename: 'image.png', mimeType: 'image/png' }],
};

test('the editor gets the brand email word for word, every link and the attached files', () => {
  const lines = brandNotesVerbatim(email, ['AI summary']);
  const all = lines.join('\n');
  assert.ok(all.includes('Please note that the last two clips in the screenshot below need to switch positions.'));
  assert.ok(all.includes('https://drive.google.com/file/d/1BQUbVaY/view?usp=sharing'));
  assert.ok(all.includes('https://drive.google.com/file/d/1Ef1Bp7V/view?usp=sharing'));
  assert.ok(all.includes('📎 Attached to the brand\'s email: sample_edit.mp4')); // pictures are shown in place, not listed
  assert.ok(all.includes('[screenshot 1]'));
  assert.ok(!all.includes('Here is the revised cut')); // our quoted email is not the brand's notes
  assert.ok(!all.includes('AI summary'));
});

test('no text of their own: the AI reading is used', () => {
  assert.deepEqual(brandNotesVerbatim({ text: '', attachments: [] }, ['the notes']), ['the notes']);
});

test('the checklist has one item per change, links ride with the item before them', () => {
  const items = checklistItems(brandNotesVerbatim(email).join('\n'));
  assert.equal(items.length, 3);
  assert.match(items[1], /switch positions.*see the links and files in the notes above/);
  assert.match(items[2], /motion graphics/);
});

test('long notes are split into Discord-sized posts, the heading first', async () => {
  const { notesAsWrittenPosts } = await import('../lib/inbox.js');
  const posts = notesAsWrittenPosts('HEAD', Array.from({ length: 30 }, (_, i) => `line ${i} ` + 'x'.repeat(100)));
  assert.ok(posts.length > 1);
  assert.ok(posts[0].startsWith('HEAD'));
  assert.ok(posts.every((p) => p.length <= 1900));
  assert.equal(posts.join('\n').match(/line \d+/g).length, 30);
});

// The real shape of Marina's email (Dec 14): Gmail wraps the plain text at ~76 characters, and the reply header with our
// address is split over two lines. Harsh, Dec 15: sentences came through broken and noocapcollab@ reached Prateek.
const wrapped = {
  text: [
    'Hi! All the clips at the beginning of the video need to be replaced. Please',
    'check the attached file, where I\'ve edited a sample version for your',
    'reference.',
    '',
    '*Please note that the last two clips in the screenshot below need to switch',
    'positions*. Also, please use the corresponding clips from the link below.',
    'https://drive.google.com/file/d/1BQUbVaY_l1YMkW93dkqJsGrd5StPHA7v/view?usp=sharing',
    'https://drive.google.com/file/d/1Ef1Bp7VTA2se_XHF2rDsSmqOpT5VSOEF/view?usp=sharing',
    '[image: image.png]',
    '',
    'There\'s one more issue with the video: the AI avatar clip below currently',
    'has no motion graphics (MG) effects at all. Please replace this section',
    'with a version that includes clear and noticeable MG elements.',
    '[image: image.png]',
    '',
    'Hashtags:',
    '#FotorAgent (required)',
    '#TalkingHeads  (required)',
    '',
    'On Mon, Dec 14, 2026 at 11:17 AM noocap collab <noocapcollab@gmail.com>',
    'wrote:',
    '',
    '> Hi Marina, here is the revised cut',
  ].join('\n'),
  attachments: [{ filename: 'image.png', mimeType: 'image/png' }, { filename: 'image.png', mimeType: 'image/png' }],
};

test('wrapped Gmail lines become whole sentences; the split reply header and our address are gone', () => {
  const lines = brandNotesVerbatim(wrapped);
  const all = lines.join('\n');
  assert.ok(lines.includes('Hi! All the clips at the beginning of the video need to be replaced. Please check the attached file, where I\'ve edited a sample version for your reference.'));
  assert.ok(lines.includes('There\'s one more issue with the video: the AI avatar clip below currently has no motion graphics (MG) effects at all. Please replace this section with a version that includes clear and noticeable MG elements.'));
  assert.ok(lines.includes('https://drive.google.com/file/d/1BQUbVaY_l1YMkW93dkqJsGrd5StPHA7v/view?usp=sharing'));
  assert.ok(lines.includes('#FotorAgent (required)'));
  assert.ok(!/noocap/i.test(all), all);
  assert.ok(!/wrote:|revised cut/.test(all));
  assert.ok(!all.includes('📎')); // only the two screenshots, shown in place
  assert.deepEqual(lines.filter((l) => /^\[screenshot/.test(l)), ['[screenshot 1]', '[screenshot 2]']);
  assert.ok(lines.indexOf('[screenshot 1]') < lines.findIndex((l) => /AI avatar/.test(l)));
});

test('an address of ours inside the brand\'s own text is left out, theirs stays', () => {
  const lines = brandNotesVerbatim({ text: 'Please send the cut to noocapcollab@gmail.com and copy marina@fotor.me on it.' });
  assert.ok(!/noocapcollab/.test(lines.join(' ')));
  assert.ok(/marina@fotor\.me/.test(lines.join(' ')));
});

test('a video n8n lists by name only is named to the editor and never fetched from Gmail', async () => {
  const { needsFetch } = await import('../lib/gmailfiles.js');
  const sample = { filename: 'Fotor sample edit.mp4', mimeType: 'video/mp4', nameOnly: true };
  assert.equal(needsFetch(sample), false);
  const lines = brandNotesVerbatim({ text: 'Please follow the sample edit I attached for the opening.', attachments: [sample] });
  assert.ok(lines.includes("📎 Attached to the brand's email: Fotor sample edit.mp4"));
});
