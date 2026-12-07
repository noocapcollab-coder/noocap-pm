import test from 'node:test';
import assert from 'node:assert/strict';
import { taskText, reminderText } from '../lib/foundertodos.js';

test('a founder task post tags the owner and asks for the tick', () => {
  const t = taskText({ task: 'Send the HubSpot contract to Duncan', client: 'Duncan', due: '2026-12-19', area: 'Backend' }, '<@1>');
  assert.match(t, /^📌 <@1>, you need to get this done:\n\*\*Send the HubSpot contract to Duncan\*\*/);
  assert.match(t, /due 19 Dec/);
  assert.match(t, /Click ✅/);
});

test('the reminder lists open tasks with links and flags overdue ones', () => {
  const r = reminderText('<@1>', [{ task: 'A', msg: '9', due: '2026-12-01', overdue: true }, { task: 'B', msg: '8' }], (t) => `https://d/${t.msg}`);
  assert.match(r, /2 tasks still open/);
  assert.match(r, /`1` \[A\]\(https:\/\/d\/9\) · due 1 Dec ⚠️ overdue/);
});
