// Bug hunter, Dec 1. The nightly test bank (21:42 UTC Nov 30, commit 2efb574) reported zenbusiness-videos-approved-nov24
// as BROKEN: Natalie's whole email "These are approved." on a deal whose cuts were with her was read as a brand_reply,
// though it passed at 20:19. Nothing in code backed the reader up: videoApprovalIn needs the word video/cut/draft, so a
// bare "These are approved" depended on the model's mood. bareCutApproval now turns it into video_feedback with the
// video approved, but only once a cut has reached the brand (never at a script stage, where it means the script).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bareApproval, bareCutApproval } from '../lib/inbox.js';
import { readerStageFixes } from '../lib/testbank.js';
import * as I from '../lib/inbox.js';

const natalie = 'Hi Noocap,\n\nThese are approved.\n\nBest always,\nNatalie';

test('a greeting, "These are approved." and a sign-off is a bare approval', () => {
  assert.equal(bareApproval(natalie), true);
  assert.equal(bareApproval('Approved! Thanks'), true);
  assert.equal(bareApproval('Hi team,\nBoth are approved, thank you!\nCheers,\nMia'), true);
  assert.equal(bareApproval('All approved.'), true);
});

test('anything more than an approval is not a bare one', () => {
  assert.equal(bareApproval('These are approved. Can you send the invoice?'), false);
  assert.equal(bareApproval('The script is approved.'), false);
  assert.equal(bareApproval('These are approved once you fix the logo at 0:04.'), false);
  assert.equal(bareApproval('Not approved yet, please wait.'), false);
  assert.equal(bareApproval(''), false);
});

test("Natalie's approval on a delivered deal becomes an approved video", () => {
  const x = bareCutApproval({ from_role: 'brand', event: 'brand_reply', needs_reply: true }, 'Delivered', natalie);
  assert.equal(x.event, 'video_feedback');
  assert.equal(x.video_approved, true);
  assert.equal(x.feedback, null);
  for (const stage of ['In Production', 'Submitted']) assert.equal(bareCutApproval({ from_role: 'brand', event: 'brand_reply' }, stage, natalie).event, 'video_feedback');
});

test('at a script stage, from our side or with a cut already counted, nothing changes', () => {
  assert.equal(bareCutApproval({ from_role: 'brand', event: 'brand_reply' }, 'Script Sent', natalie).event, 'brand_reply');
  assert.equal(bareCutApproval({ from_role: 'noocap', event: 'brand_reply' }, 'Delivered', natalie).event, 'brand_reply');
  assert.equal(bareCutApproval({ from_role: 'brand', event: 'script_approved' }, 'Delivered', natalie).event, 'script_approved');
  assert.equal(bareCutApproval({ from_role: 'brand', event: 'brand_reply' }, 'Script Sent', natalie, { cutOut: true }).event, 'video_feedback');
});

test('the test bank applies the same stage fix as production', () => {
  const x = readerStageFixes({ from_role: 'brand', event: 'brand_reply', needs_reply: true }, { stage: 'Delivered' }, I, natalie);
  assert.equal(x.event, 'video_feedback');
  assert.equal(x.video_approved, true);
});
