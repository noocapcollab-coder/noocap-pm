// Afternoon check Dec 8 (Atoms x Lindsay): a reply said "It'll be in the first draft you'll see in the next few days"
// after our Dec 7 email had already promised 3 to 4 working days. FILLER only knew "within the next few days".
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft } from '../lib/outbox.js';

test("'in the next few days' is filler like 'within the next few days'", () => {
  const body = "Hi May,<br /><br />We'll include the Christmas Countdown mention in the closing CTA. It'll be in the first draft you'll see in the next few days.<br /><br />Best,<br />Lindsay's Team";
  assert.ok(checkDraft({ body, creator: 'Lindsay' }).issues.some((i) => /promises to send something later/.test(i)));
  assert.ok(checkDraft({ body: 'You will have it over the next couple of days.', creator: 'Lindsay' }).issues.length > 0);
  assert.equal(checkDraft({ body: "Hi May,<br /><br />Thanks for the clip. We'll use it in the closing CTA as you suggested.<br /><br />Best,<br />Lindsay's Team", creator: 'Lindsay' }).issues.length, 0);
});
