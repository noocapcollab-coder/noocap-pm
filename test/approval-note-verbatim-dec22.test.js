// System check, Dec 22 afternoon (CapCut x Brad): the APPROVED alert's note is the brand's own words, never the summary
import test from 'node:test';
import assert from 'node:assert/strict';
import { approvalNote } from '../lib/inbox.js';

test("approval note keeps the brand's tracking link, hashtags and caption line", () => {
  const email = { text: "Hi Brad's team,\nOverall the video looks all good on our side, please publish at your earliest convenience.\nTracking link:\nhttps://www.capcut.com/resource/how-to-use-capcut-in-chatgpt?utm_campaign=ninjaaitools\nMust Hashtag: #CapCutDidThat #CapCutWeb\nMust include in caption: CapCut plugin is now officially available in ChatGPT.\n\n---- On Fri, 18 Dec 2026 Alisa <alisa@globeinflu.com> wrote ---\nold notes" };
  const note = approvalNote(email, { summary: ['Brand approved the final video cut.', 'Provided tracking link, hashtags, and required caption wording.'] });
  assert.match(note, /utm_campaign=ninjaaitools/);
  assert.match(note, /#CapCutDidThat/);
  assert.match(note, /officially available in ChatGPT/);
  assert.doesNotMatch(note, /old notes/);
  assert.equal(approvalNote({ text: '' }, { summary: ['Approved'] }), 'Approved');
});
