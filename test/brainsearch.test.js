import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { searchBrain } from '../lib/brainsearch.js';

test('search_brain finds the right brand section and its graph links', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'brain-'));
  fs.mkdirSync(path.join(root, 'sources/brands'), { recursive: true });
  fs.mkdirSync(path.join(root, 'graphify-out'));
  fs.writeFileSync(path.join(root, 'sources/brands/lemlist.md'), '# Lemlist\n\nBrand.\n\n## Brand wiki\nWATCH OUT: John wants the script in Google Docs.\n');
  fs.writeFileSync(path.join(root, 'sources/brands/capcut.md'), '# CapCut\n\n## Brand wiki\nWATCH OUT: Mia needs UIDs.\n');
  fs.writeFileSync(path.join(root, 'graphify-out/graph.json'), JSON.stringify({ nodes: [{ id: 'lemlist', label: 'Lemlist' }, { id: 'lindsay', label: 'Lindsay' }], links: [{ source: 'lemlist', target: 'lindsay', relation: 'works with' }] }));
  const r = searchBrain('what does Lemlist want for the script?', { root });
  assert.equal(r.results[0].title, 'Lemlist');
  assert.ok(r.links[0].includes('works with Lindsay'));
});

// Harsh, Dec 13: the PM should use everything in the second brain. Real questions against the real brain: each must
// land on the kind of page that answers it (general questions used to come back as random brand pages).
const top = (q, n = 3) => searchBrain(q).results.slice(0, n).map((r) => r.source.replace(/\\/g, '/'));
test('a general how-to question finds SOPs and lessons, not random brand pages', () => {
  for (const q of ['how do we handle a contract', 'what should I know before replying to a brand', 'how do we raise an invoice']) {
    const got = top(q);
    assert.ok(got.length, q);
    assert.ok(got.every((s) => !s.startsWith('brands/')), `${q} -> ${got.join(', ')}`);
    assert.ok(got.some((s) => /^(lessons|pages)\//.test(s)), `${q} -> ${got.join(', ')}`);
  }
});
test('a creator question finds that creator\'s own pages first', () => {
  assert.equal(top('which hooks performed best for Chris', 1)[0], 'performance/chris.md');
  assert.equal(top('what is Lindsay editing style', 1)[0], 'editing/lindsay-style.md');
  assert.equal(top('what is Valeri style', 1)[0], 'editing/valeri-style.md');
});
test('a brand question still finds the brand, in one word or two', () => {
  assert.equal(top('who is the contact at ElevenLabs', 1)[0], 'brands/elevenlabs.md');
  assert.equal(top('who is the contact at eleven labs', 1)[0], 'brands/elevenlabs.md');
  assert.ok(top('what went wrong with Vmake', 1)[0].startsWith('brands/vmake'));
});
test('one long page cannot fill the whole answer', () => {
  const r = searchBrain('which hooks performed best for Chris');
  const n = r.results.filter((x) => x.source.replace(/\\/g, '/') === 'performance/chris.md').length;
  assert.ok(n <= 3, String(n));
});
test('stems: replying, hooks and performed match their root words', async () => {
  const { stem } = await import('../lib/brainsearch.js');
  assert.equal(stem('replying'), 'reply');
  assert.equal(stem('hooks'), 'hook');
  assert.equal(stem('performed'), 'perform');
  assert.equal(stem('class'), 'class');
});
test('the creator pages are always loaded for the PM, with links flattened', async () => {
  const { brainBasics } = await import('../lib/brainsearch.js');
  const t = brainBasics();
  assert.match(t, /^SECOND BRAIN, CREATORS/);
  assert.match(t, /# Chris/);
  assert.match(t, /# Lindsay/);
  assert.ok(!t.includes('[['), 'Obsidian links flattened');
  assert.ok(t.length <= 20100);
});
