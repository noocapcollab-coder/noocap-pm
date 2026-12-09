// Bug hunter, Dec 9: two nightly test bank cases BROKEN at 21:44 UTC Dec 8 on drafts checkDraft let through.
// dreamina-chris-company-account-unasked-dec3: "The payment will be received through a company account." answered a
// company-or-individual question only Harsh can answer (rule 6). tripo-lindsay-ad-code-promise-nov30: "We are following
// up with our team to get the ad code for you." promised an ad code only Harsh has (rule 4, rule 6).
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, claimsAccountType } from '../lib/outbox.js';

test('a reply stating which account type we are paid into is held for Harsh', () => {
  const body = "Hi Jenny,\n\nThe payment will be received through a company account.\n\nBest,\nChris's Team";
  assert.equal(claimsAccountType(body), true);
  assert.ok(checkDraft({ body, creator: 'Chris' }).issues.some((i) => /kind of account/.test(i)));
  assert.equal(claimsAccountType('Hi Jenny,\nWe use a personal account for payouts.'), true);
});

test('questions and the brand\'s own account are left alone', () => {
  assert.equal(claimsAccountType('Could you confirm whether it should go to a company account?'), false);
  assert.equal(claimsAccountType('Please send the payment from your company account as usual.'), false);
  assert.equal(claimsAccountType('Thanks for the brief, we will start on the script.'), false);
});

test('"following up with our team to get the ad code" is held as a promise', () => {
  const body = "Hi Rajeshwari,\n\nWe are following up with our team to get the ad code for you.\n\nBest,\nLindsay's Team";
  assert.ok(checkDraft({ body, creator: 'Lindsay' }).issues.some((i) => /promises to send something later/.test(i)));
  const b2 = "Hi Rajeshwari,\n\nWe're reaching out to the team about the ad code.\n\nBest,\nLindsay's Team";
  assert.ok(checkDraft({ body: b2, creator: 'Lindsay' }).issues.some((i) => /promises to send something later/.test(i)));
});
