import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ourEmails, repeatsEarlier, freshCutBody, repeatedLines } from '../lib/repeatguard.js';

// The PromoCut x Brad thread as the deal page keeps it (Dec 10-12)
const T = [
  "📨 2026-12-10 · us (NOOCAP) · Re: New paid collaboration with PromoCut<br />Hi Nicole,<br /><br />Thanks for the feedback. We've passed your notes to our editor and you'll have the revised cut within 1 to 2 working days, here in this thread.<br /><br />Best,<br />Brad's Team",
  '📨 2026-12-11 · brand ("Nicole Rodrigues" \\<nicole@quilmedia.com>) · Re: New paid collaboration with PromoCut<br />Hi Brad<br /><br />Any update on this?<br /><br />All the best,<br />Nicole',
  "📨 2026-12-11 · us (NOOCAP) · Re: New paid collaboration with PromoCut<br />Hi Nicole,<br /><br />Here is the revised cut of the PromoCut video with the language pick and translated audio you requested:<br /><br />https://f.io/XGWrdOpT<br /><br />Please let us know if you approve this version or if you have any feedback.<br /><br />Best,<br />Brad's Team",
].join('\n\n');

test('reads only our own emails from the deal transcript', () => {
  const e = ourEmails(T);
  assert.equal(e.length, 2);
  assert.equal(e[0].date, '2026-12-10');
  assert.match(e[1].body, /f\.io\/XGWrdOpT/);
});

test('the Dec 11 repeat of the "passed your notes" reply is caught', () => {
  const again = "Hi Nicole,\n\nThanks for the feedback. We've passed your notes to our editor and you'll have the revised cut within 1 to 2 working days, here in this thread.\n\nBest,\nBrad's Team";
  assert.equal(repeatsEarlier(again, T)?.date, '2026-12-10');
  // a different greeting or sign-off does not make it new
  assert.equal(repeatsEarlier(again.replace('Hi Nicole,', 'Hi there,').replace('Best,', 'Thanks,'), T)?.date, '2026-12-10');
});

test('a new email is not held', () => {
  assert.equal(repeatsEarlier("Hi Nicole,\n\nThanks for following up. Our editor is working through your feedback and you'll have the revised cut within 1 to 2 working days.\n\nBest,\nBrad's Team", T), null);
  assert.equal(repeatsEarlier('Hi,\n\nThanks!\n\nBest,\nBrad\'s Team', ''), null);
});

test('the Dec 12 revised cut no longer repeats the Dec 11 cut email', () => {
  const dec12 = "Hi Nicole,\n\nHere is the revised cut of the PromoCut video with the translated audio in hook 1 that you requested:\n\nhttps://f.io/XGWrdOpT\n\nPlease let us know if you approve this version or if you have any feedback.\n\nBest,\nBrad's Team";
  assert.deepEqual(repeatedLines(dec12, T), ['https://f.io/xgwrdopt', 'please let us know if you approve this version or if you have any feedback.']);
  const out = freshCutBody(dec12, T, 'https://f.io/XGWrdOpT', 7);
  assert.match(out, /^Hi Nicole,\n\nHere is the revised cut of the PromoCut video with the translated audio in hook 1/);
  assert.match(out, /https:\/\/f\.io\/XGWrdOpT\n\nIt's the same review link as before, and it now opens the updated cut \(round 7\)\./);
  assert.match(out, /Please let us know if this version \(round 7\) is good to go, or what else you'd like changed\./);
  assert.doesNotMatch(out, /if you approve this version or if you have any feedback/);
  assert.match(out, /\n\nBest,\nBrad's Team$/);
  assert.deepEqual(repeatedLines(out, T), ['https://f.io/xgwrdopt']);
});

test('a first cut in a fresh thread is left as written', () => {
  const b = "Hi Nicole,\n\nHere is the cut for your review:\n\nhttps://f.io/abc\n\nBest,\nBrad's Team";
  assert.equal(freshCutBody(b, '', 'https://f.io/abc', 1), b);
});

// System check Dec 18 night (CapCut x Brad round 3): the email already said the link opens the updated cut, so no second note
test('freshCutBody adds no same-link note when the email already says the link opens the updated cut', async () => {
  const { freshCutBody } = await import('../lib/repeatguard.js');
  const frame = 'https://f.io/JUH0Qxr1';
  const transcript = `📨 2026-12-15 · us (NOOCAP) · Re: CapCut\nHi Alisa,\n\nHere is the revised cut:\n\n${frame}\n\nBest,\nBrad's Team`;
  const body = `Hi Alisa,\n\nHere is the revised cut incorporating your latest feedback:\n\n${frame}\n\nThis review link now opens the updated cut (round 3). Please let us know if this works or if you have any further feedback.\n\nBest,\nBrad's Team`;
  const out = freshCutBody(body, transcript, frame, 3);
  assert.equal((out.match(/opens the updated cut/g) || []).length, 1);
});
