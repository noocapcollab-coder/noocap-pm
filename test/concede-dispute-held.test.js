// Bug hunter Dec 2: PM LESSONS 'A follow-up never concedes a disputed term on our behalf' (Flova AI x Duncan, Dec 1,
// rule 91) had no code guard. A chase that calls our stated position open is now held for Harsh.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, concedesDispute } from '../lib/outbox.js';

const wrap = (s) => `Hi Niko,\n\n${s}\n\nBest,\nDuncan's Team`;

test('conceding a disputed scope or deliverable is held', () => {
  assert.ok(concedesDispute(wrap('We know the deliverable scope is still being resolved, but could you share feedback on the cut we sent on Nov 20?')));
  assert.ok(concedesDispute(wrap('Once we settle the deliverable format, we can move ahead.')));
  assert.ok(checkDraft({ body: wrap('We understand the rate is still under discussion.'), creator: 'Duncan' }).issues.some((x) => /disputed term/.test(x)));
});

test('a plain chase for the open item and questions stay allowed', () => {
  assert.equal(concedesDispute(wrap('Could you share your feedback on the cut we sent on Nov 20?')), false);
  assert.equal(concedesDispute(wrap('Is the scope still open on your side?')), false);
  assert.equal(concedesDispute(wrap('The invoice for the agreed rate is attached.')), false);
});
