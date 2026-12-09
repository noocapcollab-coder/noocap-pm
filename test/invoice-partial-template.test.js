import { test } from 'node:test';
import assert from 'node:assert/strict';
import { invoiceProblems, blocking, videosIn, fromBrandFile } from '../lib/invoiceguard.js';

// CapCut x Lindsay, Dec 10: the $2,000 invoice for videos 1-2 of 3 was stopped twice over
const convo = `📨 2026-12-07 · brand (Sophie Wilson <sophie.wilson@growmaxvalue.com>) · Re: CapCut\nPlease send a $2000 invoice for the two published videos. Company details are in the attached template.`;
const deal = { finalRate: 3000, creator: 'Lindsay', deliverables: '3 promotional videos for CapCut APP on Instagram, 30–60 seconds each, with 60-day ad code authorization per video' };
const bill = { company_name: 'GrowMaxValue Inc', source: "Sophie's invoice.xlsx template, Dec 7", at: '2026-12-07' };

test('describing words before "videos" still count the videos', () => {
  assert.equal(videosIn(deal.deliverables), 3);
  assert.equal(videosIn('2 sponsored Instagram reels'), 2);
  assert.equal(videosIn('one video'), 0);
});

test('a company read from a file the brand sent is not invented', () => {
  assert.ok(fromBrandFile(bill.source));
  assert.ok(fromBrandFile('signed contract'));
  assert.ok(!fromBrandFile('guessed'));
});

test('2 of 3 videos billed to the company in the brand\'s template goes through', () => {
  const p = invoiceProblems({ deal, bill, amount: 2000, convo });
  assert.deepEqual(blocking(p), []);
  assert.match(p.find((x) => x.k === 'amount-match').t, /2 of the 3 videos/);
});

test('a wrong amount and a made-up company are still stopped', () => {
  const p = invoiceProblems({ deal, bill: { company_name: 'Acme Holdings' }, amount: 2500, convo });
  assert.deepEqual(blocking(p).map((x) => x.k).sort(), ['amount-match', 'billing-source']);
});

test('an amount the brand asked for in its own email is not a mismatch', () => {
  const p = invoiceProblems({ deal: { finalRate: 3000, creator: 'Lindsay', deliverables: 'a campaign' }, bill, amount: 2000, convo });
  assert.equal(p.find((x) => x.k === 'amount-match').ok, true);
});
