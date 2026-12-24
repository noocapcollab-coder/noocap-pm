// System check, Dec 24 afternoon (CapCut x Lindsay (3)): the approval's must-use hashtags never reached the card's Caption.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requiredHashtags, captionWithHashtags } from '../lib/inbox.js';

test('must-use hashtags are read from the brand notes', () => {
  const notes = '#CapCutDidThat #CapCutWeb #ChatGPT #ChatGPT_Partner\nUse OneLink: https://www.capcut.com/tools/capcut-x-codex?utm_medium=social#x\nOnce the video is live, please send the link.';
  assert.deepEqual(requiredHashtags(notes), ['#CapCutDidThat', '#CapCutWeb', '#ChatGPT', '#ChatGPT_Partner']);
  assert.deepEqual(requiredHashtags('Must-use Hashtags: #KOOKOAI #KOOKOAgent'), ['#KOOKOAI', '#KOOKOAgent']);
  assert.deepEqual(requiredHashtags("Don't use #ad in the caption"), []);
  assert.deepEqual(requiredHashtags('The video at 0:12 needs a new frame'), []);
});

test('missing hashtags join the caption hashtag block; #ChatGPT does not count as #ChatGPT_Partner', () => {
  const cap = 'Great promo.\n\nThis video is sponsored by CapCut.\n\n#ad #CapCut #ChatGPT #smallbusiness';
  assert.equal(captionWithHashtags(cap, ['#CapCutDidThat', '#ChatGPT', '#ChatGPT_Partner']), 'Great promo.\n\nThis video is sponsored by CapCut.\n\n#ad #CapCut #ChatGPT #smallbusiness #CapCutDidThat #ChatGPT_Partner');
  assert.equal(captionWithHashtags(cap, ['#ChatGPT']), null);
  assert.equal(captionWithHashtags('', ['#x']), null);
});
