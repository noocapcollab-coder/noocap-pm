// Bug hunter, Dec 9: PM LESSONS 'One acknowledgement per round of cut changes, then the revised cut' (Riverside x
// Duncan, Dec 6) had no code guard. video_changes_ack went at 12:13 UTC; Jackie's extra note at 13:16 was refused the
// same ack ("already went") and the hourly reply check fell through to an AI draft: "we'll get the revised cut to you
// for final review before the go-live date". Now a refused-as-repeat ack ends there: the revised cut answers the note.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ackRoundDone } from '../lib/unanswered.js';
import { templateBlock } from '../lib/replytemplates.js';

test('a change ack refused because it already went this round ends the reply check (Riverside x Duncan, Dec 6)', () => {
  const why = templateBlock({ active: true, key: 'video_changes_ack', stages: ['Approved', 'Posted', 'Script Approved', 'Price Agreed'] }, { stage: 'Script Approved', sentRecently: 'sent' });
  assert.ok(ackRoundDone(why), why);
  assert.equal(ackRoundDone('the same reply is already waiting in Approvals (or was rejected) in this thread in the last 3 days'), false);
  assert.equal(ackRoundDone('deal is at Inbound, the template is for Approved'), false);
  assert.equal(ackRoundDone(''), false);
});

test('sweepUnanswered uses it before any AI draft', () => {
  const src = readFileSync(new URL('../lib/unanswered.js', import.meta.url), 'utf8');
  const sweep = src.slice(src.indexOf('export async function sweepUnanswered('));
  assert.ok(sweep.indexOf('ackRoundDone(r?.why)') > 0 && sweep.indexOf('ackRoundDone(r?.why)') < sweep.indexOf('writeEmail({'));
});
