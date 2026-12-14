import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBrandRound, notForBrand } from '../lib/brandsend.js';
import { isSponsored } from '../lib/editorloop.js';

const rt = (s) => ({ type: 'rich_text', rich_text: s ? [{ plain_text: s, text: { content: s } }] : [] });
const sel = (s) => ({ type: 'select', select: { name: s } });
// EVERY AI AGENT A FIRM NEEDS x Lindsay, Dec 14: Harsh's own changes on a personal video, done and back In Review
const row = (type) => ({
  last_edited_time: '2026-12-14T11:10:30.000Z',
  properties: {
    Status: sel('In Review'), TYPE: sel(type), 'Frame.io Link': { type: 'url', url: 'https://f.io/9Bgytzvp' }, Revisions: { type: 'number', number: 1 },
    'Brand Send Note': rt(''), 'Changes Requested At': { date: { start: '2026-12-14T07:36:00.000Z' } },
  },
});

test('a personal video back from changes is never a brand round', () => {
  assert.equal(notForBrand(row('PERSONAL')), true);
  assert.equal(isBrandRound(row('PERSONAL'), '2026-12-01T00:00:00Z'), false);
  assert.equal(isBrandRound(row('SPONSOR'), '2026-12-01T00:00:00Z'), true);
});

test('the row TYPE decides sponsored for the editor reminders', () => {
  assert.equal(isSponsored({ title: 'EVERY AI AGENT A FIRM NEEDS', type: 'PERSONAL' }, [{}], () => ({ id: 'x' })), false);
  assert.equal(isSponsored({ title: 'Fotor × Duncan', type: 'SPONSOR' }), true);
});
