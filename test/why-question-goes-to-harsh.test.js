// Bug hunter, Nov 30. Test bank gate after ff7023e (07:41 UTC) reported emergent-chris-why-script-nov26 as a regression:
// the draft avoided a made-up motive but still answered Karan's "why was the script shared before the agreement?"
// without Harsh (rule 84: the reply waits for his words). Nothing routed a why-question to him: the inbox only did so
// when the reader happened to set needs_our_info, and the hourly reply check drafted a reply. asksWhyWe now sends it to
// Harsh in the inbox, keeps the hourly check from drafting, and the bank mirrors that.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { asksWhyWe, applyTextGuards } from '../lib/inbox.js';
import { heartbeatSkip } from '../lib/testbank.js';

const karan = "Hi team,\n\nCould you clarify why the script was shared before the agreement was finalised, and without Chris confirming the Video Gen brief?\n\nBest,\nKaran";

test("Karan's why-question is found and sent to Harsh by the inbox", () => {
  assert.match(asksWhyWe(karan), /why the script was shared before the agreement/);
  const x = applyTextGuards({ from_role: 'brand', event: 'brand_reply', needs_reply: true, needs_our_info: false, template: 'contract_ack' }, { text: karan });
  assert.equal(x.needs_our_info, true);
  assert.equal(x.template, null);
  assert.match(x.info_needed, /why the script was shared/);
});

test('other why-questions and intent questions count, plain emails do not', () => {
  assert.ok(asksWhyWe('Why did you post the reel before our approval?'));
  assert.ok(asksWhyWe("We'd like to understand why the video went live early."));
  assert.ok(asksWhyWe("What is Chris's intent with the Video Gen brief?"));
  assert.equal(asksWhyWe('Thanks, the script looks great. Please go ahead and film.'), '');
  assert.equal(asksWhyWe("Here's why we love this format: it converts. Can you send the cut by Friday?"), '');
  assert.equal(asksWhyWe('Thanks for the update.\n\nOn Mon, Nov 23, 2026 at 10:00 Karan wrote:\n> Why was it shared?'), ''); // quoted history
});

test('the test bank scores no reply for a why-question, like production', () => {
  assert.match(heartbeatSkip({ expect: { kind: 'Reply' }, email: { text: karan }, deal: {} }), /asksWhyWe/);
  assert.equal(heartbeatSkip({ expect: { kind: 'Reply' }, email: { text: 'Thanks, all good!' }, deal: {} }), '');
});

test('the hourly reply check lists a why-question for Harsh instead of drafting', () => {
  const src = readFileSync(new URL('../lib/unanswered.js', import.meta.url), 'utf8');
  const i = src.indexOf('asksWhyWe(it.text)');
  assert.ok(i > 0 && i < src.indexOf("writeEmail({ kind: 'Reply'"));
});
