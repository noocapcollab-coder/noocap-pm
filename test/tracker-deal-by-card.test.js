import test from 'node:test';
import assert from 'node:assert/strict';
import { pickDealForRow } from '../lib/brandsend.js';
import { trackerDeal, brandContacts } from '../lib/brandemails.js';

// Harsh, Dec 7: "Dreamina × Chris" on EDIT TRACKER showed ViralVibe's contacts (a finished deal) instead of Katlas's
const deals = [
  { id: 'bd5', brand: 'Dreamina', creator: 'Chris', stage: 'Paid', brandEmail: 'outreach@katlasmedia.com', linkedVideo: 'https://app.notion.com/p/Dreamina-Chris-3ea508e99dda815490c2e0994cd53cea', created: '2026-09-29' },
  { id: 'bd70', brand: 'Dreamina', creator: 'Chris', stage: 'Script Sent', brandEmail: 'outreach@katlasmedia.com', threadCc: 'siyu@katlasmedia.com, silvia@katlasmedia.com', linkedVideo: 'https://app.notion.com/p/Dreamina-Chris-3ea508e99dda815490c2e0994cd53cea', created: '2026-11-08' },
  { id: 'bd77', brand: 'Dreamina', creator: 'Chris', stage: 'Script Sent', brandEmail: 'jenny@viralvibe.llc', threadCc: 'camila@viralvibe.llc', linkedVideo: 'https://app.notion.com/p/416508e99dda8157aab6de83b39f4356', created: '2026-11-11' },
];

test('the row follows its own video card, then open deals', () => {
  const row = { title: 'Dreamina × Chris', creator: 'Chris', videoId: '3ea508e99dda815490c2e0994cd53cea' };
  assert.equal(pickDealForRow(row, deals).id, 'bd70');
  assert.equal(brandContacts(trackerDeal(deals, row.title, row.creator, row.videoId)), 'outreach@katlasmedia.com, siyu@katlasmedia.com, silvia@katlasmedia.com');
  assert.equal(pickDealForRow({ ...row, videoId: '416508e99dda8157aab6de83b39f4356' }, deals).id, 'bd77');
});
