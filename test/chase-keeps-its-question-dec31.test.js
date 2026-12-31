// ChatGPT x Duncan (Delton, Viral Nation), Dec 31, flagged by Harsh: the Dec 30 payment chase went out as only "Thanks
// for checking on that with the AP team." The rule 126 filter dropped the whole question because its "now that the
// holidays have passed" had no comma in front.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dropFalseTiming, keepPaymentAsk, asksSomething } from '../lib/outbox.js';

const DEC30 = new Date('2026-12-30T18:37:00Z');
const sig = "\n\nBest,\nDuncan's Team";
const lead = 'Hi Delton,\n\nThanks for checking on that with the AP team.';

test('the false holiday clause comes out without a comma and the question stays', () => {
  const out = dropFalseTiming(`${lead} Could you let us know if there is any update on whether the payment went through, or when we can expect it to hit our account now that the holidays have passed?${sig}`, DEC30);
  assert.equal(out, `${lead} Could you let us know if there is any update on whether the payment went through, or when we can expect it to hit our account?${sig}`);
  assert.equal(dropFalseTiming('Could you confirm now that the holidays are over when we can expect the payment?', DEC30), 'Could you confirm when we can expect the payment?');
  assert.equal(dropFalseTiming("When can we expect the payment now that the holidays are over and everyone is back?", DEC30), 'When can we expect the payment?');
});

test('a chase whose question was removed gets a plain ask back, before the sign-off', () => {
  const out = keepPaymentAsk(`${lead} When will it land?${sig}`, `${lead}${sig}`, { invoiceAmount: 1800, invoiceNumber: 'INV-004' });
  assert.equal(out, `${lead}\n\nCould you please let us know when we can expect the $1,800 payment for INV-004?${sig}`);
  const same = `${lead} When will it land?${sig}`;
  assert.equal(keepPaymentAsk(same, same, {}), same);
  // written without an ask on purpose: left alone here, held by sendGuard
  assert.equal(keepPaymentAsk(`${lead}${sig}`, `${lead}${sig}`, {}), `${lead}${sig}`);
});

test('what counts as asking', () => {
  assert.equal(asksSomething(`${lead}${sig}`), false);
  assert.ok(asksSomething("Hi Delton,\n\nWe'd really appreciate a confirmed timeline for when this will be processed.\n\nBest"));
  // PromoCut x Brad, Dec 29: a real reminder with no question mark still goes out on its own
  assert.ok(asksSomething('Just checking in on the $800 invoice sent on December 17 to confirm it reached you.'));
  assert.ok(asksSomething('Please let us know once it is sent.'));
});
