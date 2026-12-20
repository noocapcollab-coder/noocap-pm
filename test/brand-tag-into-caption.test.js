// Rule 113 / PM LESSONS "A brand's publishing steps go onto the card before the post goes live" (Luma AI x Lindsay and
// x Chris, Dec 17-20): Upendra's approval said "Tag @lumalabsai"; the note reached Brand Notes but never the Caption, so
// both Reels went live untagged. saveBrandNotes now puts the handle into the card's Caption before posting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requiredHandles, captionWithHandles } from '../lib/inbox.js';

const lumaNotes = [
  'Publish the approved video & Post the story',
  'Include the Luma-approved CTA in the caption',
  'Tag @lumalabsai',
  'Include the appropriate sponsorship disclosure',
  'Add your tracking link to your Instagram bio when the Reel goes live',
].join('\n');

const lindsayCaption = "Every shot in this walkthrough came from regular listing photos 🏡\n\nComment LUMA and I'll share the skill 👇\n\nThis video is sponsored by Luma.\n\n#ad #lumaai #realestate #aivideo #realtor";

test('the handle a brand says to tag is found, addresses and other handles are not', () => {
  assert.deepEqual(requiredHandles(lumaNotes), ['@lumalabsai']);
  assert.deepEqual(requiredHandles('Please tag @Teamily and add #Teamily to the caption'), ['@Teamily']);
  assert.deepEqual(requiredHandles('Send the ad code to upendra@njagency.co once live'), []);
  assert.deepEqual(requiredHandles('Loved the hook from @someotherguy, great work'), []);
  assert.deepEqual(requiredHandles("Please don't tag @lumalabsai in the Story"), []);
});

test('the caption gets the missing handle above the hashtags, and nothing changes when it is there', () => {
  const next = captionWithHandles(lindsayCaption, ['@lumalabsai']);
  assert.ok(next.includes('@lumalabsai'));
  assert.ok(next.endsWith('#ad #lumaai #realestate #aivideo #realtor'));
  assert.ok(next.indexOf('@lumalabsai') < next.indexOf('#ad'));
  assert.equal(captionWithHandles(next, ['@lumalabsai']), null);
  assert.equal(captionWithHandles('Sponsored by @lumalabsai.', ['@lumalabsai']), null);
  assert.equal(captionWithHandles('Sponsored by @LumaLabsAI', ['@lumalabsai']), null);
  // a longer handle that only starts the same way does not count as tagged
  assert.ok(captionWithHandles('Thanks @lumalabsai_fans', ['@lumalabsai']).includes('\n\n@lumalabsai'));
  // no caption yet: the writer's caption comes first, never a bare tag
  assert.equal(captionWithHandles('', ['@lumalabsai']), null);
  // a caption with no hashtag block gets the tag at the end
  assert.equal(captionWithHandles('Built with Teamily.', ['@Teamily']), 'Built with Teamily.\n\n@Teamily');
});
