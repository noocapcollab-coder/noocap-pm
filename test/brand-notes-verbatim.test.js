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
  attachments: [{ filename: 'sample_edit.mp4' }, { filename: 'image.png' }],
};

test('the editor gets the brand email word for word, every link and the attached files', () => {
  const lines = brandNotesVerbatim(email, ['AI summary']);
  const all = lines.join('\n');
  assert.ok(all.includes('Please note that the last two clips in the screenshot below need to switch positions.'));
  assert.ok(all.includes('https://drive.google.com/file/d/1BQUbVaY/view?usp=sharing'));
  assert.ok(all.includes('https://drive.google.com/file/d/1Ef1Bp7V/view?usp=sharing'));
  assert.ok(all.includes('📎 Attached to the brand\'s email: sample_edit.mp4, image.png'));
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
