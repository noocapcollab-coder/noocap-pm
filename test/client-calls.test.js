import test from 'node:test';
import assert from 'node:assert/strict';
import { dueStage, message } from '../lib/clientcalls.js';

const at = (iso) => Date.parse(iso); // UTC; 10am IST = 04:30 UTC
const m = { callDay: '2026-12-08', nextCall: '2026-12-22', recap: null, midpoint: null, precall: null, hasItems: true, client: 'Lindsay', url: 'u', decisions: 'Test two new hooks' };

test('recap the day after, midpoint a week later, pre-call the day before', () => {
  assert.equal(dueStage(m, at('2026-12-08T12:00:00Z')), null);
  assert.equal(dueStage(m, at('2026-12-09T03:00:00Z')), null); // before 10am IST
  assert.equal(dueStage(m, at('2026-12-09T05:00:00Z')), 'recap');
  assert.equal(dueStage({ ...m, recap: '2026-12-09' }, at('2026-12-12T05:00:00Z')), null);
  assert.equal(dueStage({ ...m, recap: '2026-12-09' }, at('2026-12-15T05:00:00Z')), 'midpoint');
  assert.equal(dueStage({ ...m, recap: '2026-12-09', midpoint: '2026-12-15' }, at('2026-12-21T05:00:00Z')), 'precall');
  assert.equal(dueStage({ ...m, hasItems: false }, at('2026-12-09T05:00:00Z')), null);
});

test('posts are embeds with an owner table and one field per owner', () => {
  const todos = [{ task: 'Build 2 hook videos', owner: 'Harsh', status: 'Done', result: '2 posted, 40k views', update: '' }, { task: 'New CTA angle', owner: 'Pratham', status: 'Open', update: '', result: '' }, { task: 'Client: Lindsay sends footage', owner: '', status: 'Open', update: '', result: '' }];
  const r = message('recap', m, todos);
  assert.match(r.embed.description, /Owner +Open +Done\nHarsh +0 +1\nPratham +1 +0\nClient +1 +0/);
  assert.deepEqual(r.embed.fields.map((f) => f.name), ['🛠️ Harsh · 1 task', '🧠 Pratham · 1 task', '🤝 Client · 1 task']);
  assert.match(r.embed.fields[2].value, /`1` Lindsay sends footage/);
  assert.match(r.embed.description, /• Test two new hooks/);
  const mid = message('midpoint', m, todos);
  assert.equal(mid.embed.fields.some((f) => /Harsh/.test(f.name)), false);
  assert.match(message('precall', m, todos).embed.fields[0].value, /2 posted, 40k views/);
  assert.equal(message('midpoint', m, [todos[0]]), null);
  assert.match(r.text, /Pratham/);
});

test('a UTC call time counts on its Mumbai day', async () => {
  const { dayOf } = await import('../lib/clientcalls.js');
  assert.equal(dayOf('2026-12-04T18:59:00.000Z'), '2026-12-05');
  assert.equal(dayOf('2026-12-22'), '2026-12-22');
});
