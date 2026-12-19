// Rule 110 (Squarespace x Duncan, Dec 18 23:31 UTC): Gabbie's "approved with the Claude Code text blurred, upload and
// schedule by EOD today" got video_changes_ack ("you'll have the revised cut within 1 to 2 working days"). Only the
// LLM send check held it; PM LESSONS "An approval that needs one small fix by a same-day deadline gets no '1 to 2
// working days' ack" had no code guard. Bug hunter Dec 19 night.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sameDayApprovalFix } from '../lib/replytemplates.js';

const GABBIE = "Great news, Squarespace has approved Duncan's Short! Please blur the Claude Code text, then upload it privately and schedule it by EOD today, and send us the private link and a screenshot of the schedule.";

test('an approval with one fix due today is caught', () => {
  assert.equal(sameDayApprovalFix(GABBIE), true);
  assert.equal(sameDayApprovalFix('Please swap the end card and post it tonight.', { approved_after_changes: true }), true);
  assert.equal(sameDayApprovalFix('Looks great, just fix the typo at 0:12 and send it back by end of day.'), true);
});

test('ordinary change notes still get the changes ack', () => {
  assert.equal(sameDayApprovalFix('A few notes: make the logo bigger and cut the intro by 2 seconds.'), false);
  assert.equal(sameDayApprovalFix('Approved with one change: blur the text. Please schedule it for Jan 19.'), false);
  assert.equal(sameDayApprovalFix('We reviewed it today and have these changes: shorter hook, new CTA.'), false);
  assert.equal(sameDayApprovalFix(''), false);
});

test('both change-ack paths check it before sending', () => {
  const inbox = readFileSync(new URL('../lib/inbox.js', import.meta.url), 'utf8');
  assert.match(inbox, /sameDayApprovalFix\(latestText\(email\.text \|\| ''\), x\)\) \{\s*\n\s*did \+= ' · no "1 to 2 working days" ack/);
  const un = readFileSync(new URL('../lib/unanswered.js', import.meta.url), 'utf8');
  assert.match(un, /const r = sameDay \? null : await R\.sendTemplateToDeal/);
});
