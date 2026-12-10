import test from 'node:test';
import assert from 'node:assert/strict';
import { brandWalkedAway } from '../lib/memory.js';
import { brandEndedDeal } from '../lib/heartbeat.js';

// System check Dec 10 (Panda Security x Valeri, BD-32): "Unfortunately the client has decided not to approve his profile
// in this occasion." was not read as the brand walking away, so the deal kept waiting for a brief with a chase due Dec 13.
const CAMILA = 'Hi, Unfortunately the client has decided not to approve his profile in this occasion. Best, Camila';

test('a client not approving or selecting the creator is the brand walking away', () => {
  assert.equal(brandWalkedAway(CAMILA), true);
  assert.equal(brandWalkedAway('The client chose not to select you for this campaign.'), true);
  assert.equal(brandWalkedAway("Sadly Valeri's profile was not selected by the client."), true);
  assert.equal(brandEndedDeal({ memory: 'HISTORY:\n2026-12-10 us: followed up on creative brief.\n2026-12-10 brand: informed that the client decided not to approve the profile.' }, null), true);
});

test('not approving a script or cut as it stands is not walking away', () => {
  assert.equal(brandWalkedAway('We decided not to approve the script as it is, please see the notes.'), false);
  assert.equal(brandWalkedAway('The client has not approved the video yet, feedback by Friday.'), false);
  assert.equal(brandWalkedAway('We decided not to approve the cut until the music is changed.'), false);
});
