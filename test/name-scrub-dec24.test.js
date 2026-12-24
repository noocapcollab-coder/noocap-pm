import test from 'node:test';
import assert from 'node:assert/strict';
import { swapName, scrubPatch } from '../lib/scrub.js';

const OLD = Buffer.from('UnVkcmFrc2g=', 'base64').toString();

test('swapName rewrites the old name, capitalised at a sentence start', () => {
  assert.equal(swapName(`${OLD}'s script for "X" is ready`), `The script writer's script for "X" is ready`);
  assert.equal(swapName(`Brief sent to ${OLD} · A × B`), 'Brief sent to the script writer · A × B');
  assert.equal(swapName(`We owe: ${OLD} writing the script`), 'We owe: The script writer writing the script');
});

test('scrubPatch keeps links and clears a select set to him', () => {
  const page = { properties: {
    Why: { type: 'rich_text', rich_text: [{ type: 'text', plain_text: `${OLD}'s script`, text: { content: `${OLD}'s script`, link: { url: 'https://x.y' } }, annotations: { bold: true } }] },
    Scriptwriter: { type: 'select', select: { name: OLD } },
    Clean: { type: 'rich_text', rich_text: [{ type: 'text', plain_text: 'fine', text: { content: 'fine' } }] },
  } };
  const p = scrubPatch(page);
  assert.equal(p.Why.rich_text[0].text.content, "The script writer's script");
  assert.equal(p.Why.rich_text[0].text.link.url, 'https://x.y');
  assert.deepEqual(p.Scriptwriter, { select: null });
  assert.equal(p.Clean, undefined);
  assert.equal(scrubPatch({ properties: { Clean: page.properties.Clean } }), null);
});
