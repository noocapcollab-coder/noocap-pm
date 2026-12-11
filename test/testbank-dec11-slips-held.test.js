import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, narratesEditorWork, promisesWork } from '../lib/outbox.js';

// Bug hunter Dec 11: the 03:46 UTC test bank gate scored three writer drafts that every production guard let through
// (heldByGuards returned nothing), so they would have reached Approvals as clean replies.

test('"we are checking our logs" with no answer is held (holo-valeri-when-seen-nov24, Dec 11)', () => {
  const body = "Hi Milda,\n\nWe don't have the exact dates on hand right now, so we are checking our logs to see when the ad was active.\n\nBest,\nValeri's Team";
  assert.equal(promisesWork(body), true);
  assert.ok(checkDraft({ body, creator: 'Valeri' }).issues.length > 0);
});

test('"Our team is reviewing ... and we will send over the updated version" is held (capcut-chris-corrected-invoice-promise-dec1, Dec 11)', () => {
  const body = "Hi Mia,\n\nOur team is reviewing the invoice and contract details to ensure everything matches, and we will send over the updated version.\n\nBest,\nChris's Team";
  assert.equal(promisesWork(body), true);
});

test('"We have made the two changes ... logo ..." with no cut link is held (dreamina-chris-editor-adjusting-dec7, Dec 11)', () => {
  const body = "Hi Kepan,\n\nWe have made the two changes as requested, adding the Dreamina AI logo top right for about 5 seconds at the start and end and inserting the asset credit line at 24 to 29 seconds, and we have updated the tracking link.\n\nBest,\nChris's Team";
  assert.equal(narratesEditorWork(body), true);
});

test('a revised cut handed over with its link, a script line and a caption line stay untouched', () => {
  assert.equal(narratesEditorWork("Hi Kepan,\n\nWe have made the two changes, here is the revised cut: https://drive.google.com/file/d/abc/view\n\nBest,\nChris's Team"), false);
  assert.equal(narratesEditorWork("Hi Kepan,\n\nWe have updated the script with your notes.\n\nBest,\nChris's Team"), false);
  assert.equal(narratesEditorWork("Hi Kepan,\n\nWe have updated the caption with the new tracking link.\n\nBest,\nChris's Team"), false);
  assert.equal(promisesWork("Hi Mia,\n\nWe checked our records and the invoice matches the contract.\n\nBest,\nChris's Team"), false);
});
