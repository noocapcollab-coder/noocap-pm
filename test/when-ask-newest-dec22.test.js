// System check, Dec 22 afternoon: capcut-brad-answer-newest-nov19. A brand whose newest lines ask when gets Harsh's
// date, so a reply without any date or timeline is held (checkDraft), and the quoted history never counts as the ask.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, asksWhenNewest, givesWhen } from '../lib/outbox.js';

const alisa = 'Hi there,\n\nJust checking in to see if the video can be produced within this week or the next. If not please tell us your earliest timeline for the video.\n\nBest regards,\nAlisa\n\n---- On Tue, 17 Nov 2026 11:35:29 +0800 Alisa <alisa@globeinflu.com> wrote ---\n\nHi there,\n\nWould it be possible to continue with the original brief for Brad instead?';

test('a reply with no timeline to a newest "when" ask is held for Harsh', () => {
  assert.match(asksWhenNewest(alisa), /earliest timeline|within this week/);
  const bad = "Hi Alisa,\n\nWe can produce the video using the original script, so we will share the Frame.io link for review.\n\nBest,\nBrad's Team";
  assert.ok(checkDraft({ body: bad, creator: 'Brad', brandText: alisa }).issues.some((i) => /asks when/.test(i)));
});

test("Harsh's date in the reply passes, and a when-ask only in the quoted history does not count", () => {
  const good = "Hi Alisa,\n\nBrad can have the video ready for your review on December 29.\n\nBest,\nBrad's Team";
  assert.ok(!checkDraft({ body: good, creator: 'Brad', brandText: alisa }).issues.some((i) => /asks when/.test(i)));
  assert.ok(givesWhen('ready next week'));
  const quotedOnly = 'Thanks, the script looks great!\n\nOn Mon, Dec 21, 2026 at 9:00 AM Sam <sam@x.com> wrote:\n> what is the earliest timeline?';
  assert.equal(asksWhenNewest(quotedOnly), '');
  assert.equal(asksWhenNewest('Thanks for the update, looks good.'), '');
});
