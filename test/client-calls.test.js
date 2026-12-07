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

test('messages group by owner and the pre-call lists results', () => {
  const todos = [{ task: 'Build 2 hook videos', owner: 'Harsh', status: 'Done', result: '2 posted, 40k views', update: '' }, { task: 'New CTA angle', owner: 'Pratham', status: 'Open', update: '', result: '' }];
  assert.match(message('recap', m, todos), /\*\*Harsh\*\*\n• Build 2 hook videos/);
  assert.match(message('midpoint', m, todos), /Pratham/);
  assert.doesNotMatch(message('midpoint', m, todos), /hook videos/);
  assert.match(message('precall', m, todos), /2 posted, 40k views/);
  assert.equal(message('midpoint', m, [todos[0]]), null);
});

test('a UTC call time counts on its Mumbai day', async () => {
  const { dayOf } = await import('../lib/clientcalls.js');
  assert.equal(dayOf('2026-12-04T18:59:00.000Z'), '2026-12-05');
  assert.equal(dayOf('2026-12-22'), '2026-12-22');
});
