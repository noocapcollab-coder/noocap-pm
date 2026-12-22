import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, asksCaptionNewest, givesCaption } from '../lib/outbox.js';

// Bug hunter, Dec 22 (rule 100): test bank teamily-brad-caption-benefits-dec14 broke again at 16:46 UTC. Alyssa asked for
// the caption with the benefits of joining the group and the writer promised to send it later; no guard stopped it.
const brand = 'Hi Brad\'s Team,\nCould you send over the caption including the benefits of joining the group?\nThanks, Alyssa\n\nOn Mon, Dec 14, 2026 at 9:00 AM Brad\'s Team <x@noocap.com> wrote:\n> old';

test('a caption ask answered with a promise is held for Harsh (Teamily AI x Brad, rule 100)', () => {
  const promise = 'Hi Alyssa,\n\nThanks for the note. We will add the benefits of joining the group to the caption and send it over for your review.\n\nBest,\nBrad\'s Team';
  const { issues } = checkDraft({ body: promise, creator: 'Brad', brandText: brand });
  assert.ok(issues.some((i) => /asks for the caption/.test(i)), issues.join(' | '));
});

test('a reply that carries the caption passes', () => {
  const real = 'Hi Alyssa,\n\nHere is the updated caption:\n"Join the Teamily group to get daily AI tips, live Q&As and early access to new features."\n#Teamily @teamily.ai\n\nBest,\nBrad\'s Team';
  const { issues } = checkDraft({ body: real, creator: 'Brad', brandText: brand });
  assert.ok(!issues.some((i) => /asks for the caption/.test(i)), issues.join(' | '));
});

test('only a request in the newest message counts, never a caption the brand gives or one in the quoted history', () => {
  assert.equal(asksCaptionNewest('Approved! Please post with the caption below.\nCaption: Try it today'), '');
  assert.equal(asksCaptionNewest('Looks great, go ahead.\n\nOn Tue, Dec 1 wrote:\n> Could you send the caption?'), '');
  assert.ok(asksCaptionNewest('It looks excellent, please send the cover and caption for review.'));
  assert.ok(asksCaptionNewest("What's the caption going to be?"));
});

test('givesCaption spots a labelled caption, hashtags or a quoted passage', () => {
  assert.ok(givesCaption('Caption: Join the group for daily AI tips and more'));
  assert.ok(givesCaption('Here it is: #Teamily'));
  assert.equal(givesCaption('We will send the caption over shortly.'), false);
});

test('the fixed caption_line reply counts as carrying the caption', async () => {
  const { captionReplyBody } = await import('../lib/assetsreply.js');
  assert.ok(givesCaption(captionReplyBody('Try Teamily today and join thousands of creators building with AI.')));
});
