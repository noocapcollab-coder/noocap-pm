import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { brandWalkedAway } from '../lib/memory.js';
import { brandEndedDeal } from '../lib/heartbeat.js';

// Bug hunter, Dec 7 (Tripo 3D x Valeri, BD-42): Zeelot wrote on Dec 1 "we weren't able to successfully move forward
// with the collaboration with Tripo in the end". brandWalkedAway did not know "weren't able to ... move forward", so the
// deal kept "Waiting for Tripo 3D to provide the contract" (rule 94), and six days later the heartbeat's quiet-brand
// branch drafted a "follow-up 1" that the writer turned into a close-out, which sent itself at 19:15 UTC without Harsh.
const ZEELOT = "I'm sorry to let you know that we weren't able to successfully move forward with the collaboration with Tripo in the end.";

test('"weren\'t able to (successfully) move forward" is a brand walking away', () => {
  assert.equal(brandWalkedAway(ZEELOT), true);
  assert.equal(brandWalkedAway('Unfortunately we are unable to move forward with this campaign.'), true);
  assert.equal(brandWalkedAway("We won't be able to proceed with the partnership."), true);
  assert.equal(brandWalkedAway('The client decided to go with another creator.'), true);
});

test('ordinary emails are not read as walking away', () => {
  assert.equal(brandWalkedAway('Looks great, you can move forward with filming.'), false);
  assert.equal(brandWalkedAway("We're excited to move forward! Contract attached."), false);
  assert.equal(brandWalkedAway('We were able to move forward with the client, brief below.'), false);
});

test('a deal whose newest email is the brand walking away gets no follow-up', () => {
  const memory = 'AGREED: rate $1,300\n\nHISTORY:\n2026-11-30 us / NOOCAP followed up on the contract.\n2026-12-01 brand / Zeelot informed that the collaboration with Tripo will not move forward.\n\nOPEN NOW: Nothing is pending.';
  assert.equal(brandEndedDeal({ memory }, null), true);
  assert.equal(brandEndedDeal({ memory: '' }, { side: 'brand', summary: ZEELOT }), true);
  // Our own later email doesn't reopen it, the brand's newest line still decides
  assert.equal(brandEndedDeal({ memory: memory.replace('\n\nOPEN NOW', '\n2026-12-08 us / NOOCAP thanked Zeelot.\n\nOPEN NOW') }, null), true);
  // The brand came back after walking away: a live deal again
  assert.equal(brandEndedDeal({ memory: memory.replace('\n\nOPEN NOW', '\n2026-12-05 brand / Zeelot shared a new brief for Tripo.\n\nOPEN NOW') }, null), false);
  assert.equal(brandEndedDeal({ memory: 'HISTORY:\n2026-12-01 brand / Zeelot asked for the script.' }, { side: 'brand', summary: 'asked when the script comes' }), false);
});

test('the heartbeat checks brandEndedDeal before drafting a follow-up', () => {
  const src = readFileSync(new URL('../lib/heartbeat.js', import.meta.url), 'utf8');
  assert.match(src, /brandEndedDeal\(deal, lastMail\)/);
});
