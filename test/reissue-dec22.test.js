import test from 'node:test';
import assert from 'node:assert/strict';
import { reissueBody } from '../lib/invoicing.js';

test('the reissue email says which invoices it replaces and lists the finance details', () => {
  const b = reissueBody({ name: 'Jenny', oldNumbers: ['INV-013', 'INV-017'], amount: 1200, company: 'ViralVibe LLC', payee: 'CORD Creations\n715 N Patterson Park Ave', memo: 'Publishing date: November 18, 2026\nPublishing account: https://www.instagram.com/thechriscordero/', creator: 'Chris' });
  assert.match(b, /^Hi Jenny,/);
  assert.match(b, /disregard the earlier invoices \(INV-013, INV-017\), which are now cancelled/);
  assert.match(b, /Bill to: ViralVibe LLC\nPublishing date: November 18, 2026/);
  assert.match(b, /Payee: CORD Creations, 715 N Patterson Park Ave/);
  assert.match(b, /\{\{invoice_link\}\}/);
});
