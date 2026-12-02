import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLeadBrand } from '../lib/leads.js';

// Dec 2, 18:56 UTC: the lead reader returned "<UNKNOWN>" as the brand and the lead was filed as "<UNKNOWN> × Lindsay"
test('a placeholder brand from the lead reader is dropped so the lead falls back to the thread subject', () => {
  for (const b of ['<UNKNOWN>', 'UNKNOWN', 'Unknown', 'unknown brand', 'N/A', '[brand]', 'Not stated', '  ', null, undefined]) {
    assert.equal(cleanLeadBrand(b), '', String(b));
  }
});

test('a real brand name is kept as written', () => {
  for (const b of ['Cantina', 'CodeRabbit', 'Tokkey', 'HighLevel', 'Unknown Worlds Entertainment', 'n8n']) {
    assert.equal(cleanLeadBrand(b), b);
  }
});
