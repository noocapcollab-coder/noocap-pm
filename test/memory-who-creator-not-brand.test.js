import test from 'node:test';
import assert from 'node:assert/strict';
import { memoryWho } from '../lib/inbox.js';

// Bug hunter Dec 7: Chris's own reply in the Renoise thread was filed as "brand (...)" by the brief-update path, so the
// hourly reply check answered it with the script_changes_ack ("Hi Chris, thanks for the notes") to the brand.
test("a creator's own address is filed as the creator's team, never as the brand", () => {
  assert.equal(memoryWho('"Chris Cordero" <collab@chriscordero.net>', { creator: 'Chris' }, { from_role: 'brand' }), "Chris's team");
  assert.equal(memoryWho('Somebody <a@b.com>', { creator: 'Chris' }, { from_role: 'creator' }), "Chris's team");
});
test('a brand stays the brand and our inbox stays us', () => {
  assert.equal(memoryWho('"Helen" <renoise@net.noxinfluencer.com>', { creator: 'Chris' }, { from_role: 'brand' }), 'brand ("Helen" <renoise@net.noxinfluencer.com>)');
  assert.equal(memoryWho('noocap collab <noocapcollab@gmail.com>', { creator: 'Chris' }, {}), 'us (NOOCAP)');
});

test('a fixed reply never greets the deal’s own creator', async () => {
  const { fillTemplate } = await import('../lib/replytemplates.js');
  const out = fillTemplate('Hi {name},\n\nThanks.\n\nBest,\n{creator}\'s Team', { from: '"Chris Cordero" <collab@chriscordero.net>', deal: { creator: 'Chris', brand: 'Renoise' } });
  assert.match(out, /^Hi there,/);
  const ok = fillTemplate('Hi {name},', { from: '"Helen" <renoise@net.noxinfluencer.com>', deal: { creator: 'Chris' } });
  assert.equal(ok, 'Hi Helen,');
});
