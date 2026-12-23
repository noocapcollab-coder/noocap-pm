// Bug hunter Dec 23: rule 118 (Runway AI x Chris, Dec 22) had no code guard. A reply into a thread whose newest brand
// message says the conversation moved to a new thread is held for Harsh.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, movedThreadNewest } from '../lib/outbox.js';

const MOVED = "Hi team,\n\nI've started a new email thread for the second booking, please check it.\n\nBest,\nNatalie\n\nOn Mon, Dec 22, 2026 at 10:00 AM Chris's Team <x@y.com> wrote:\n> old stuff";

test('a brand that moved to a new thread holds a reply in the old one', () => {
  assert.ok(movedThreadNewest(MOVED));
  assert.ok(movedThreadNewest('Please reply in the other thread going forward.'));
  assert.ok(movedThreadNewest("We're moving this to a separate email chain with our finance team."));
  const c = checkDraft({ body: "Hi Natalie,\n\nCould you send your billing details?\n\nBest,\nChris's Team", creator: 'Chris', brandText: MOVED });
  assert.ok(c.issues.some((i) => /rule 118/.test(i)));
});

test('ordinary mentions of threads, emails or quoted history do not count', () => {
  assert.equal(movedThreadNewest('Thanks, the new version looks great. Please post on Friday.'), '');
  assert.equal(movedThreadNewest('Sharing the brief below in this thread.'), '');
  assert.equal(movedThreadNewest('Approved!\n\nOn Dec 1 Natalie wrote:\n> I\'ve started a new email thread, please check it.'), '');
  assert.equal(movedThreadNewest('I sent a new email with the contract attached.'), '');
  assert.equal(movedThreadNewest('We started a new campaign this month.'), '');
});
