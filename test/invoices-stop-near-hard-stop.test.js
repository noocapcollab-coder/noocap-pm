// Bug hunter (Dec 16): the 12:34 IST heartbeat ended Partial, "Stopped after 250s, stuck on: after Deal emails". The
// Invoices step let two billing-detail asks run "overtime" however late the tick was, and the pay links after it had no
// clock check at all, so a tick that reached Invoices late could run into api/tick.js's 250 s hard stop. Once the
// heartbeat is near that stop (hardLate) no deal starts, billing asks included; the next tick picks them up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.PAYMENT_KEYS_SECRET = process.env.PAYMENT_KEYS_SECRET || 'test-secret';

const billingAskDeal = () => ({ id: 'd1', brand: 'Acme', creator: 'Chris', stage: 'Posted', finalRate: 1000, brandEmail: 'sam@acme.com', billing: '', billingRequested: '', stripeInvoices: '' });

test('near the hard stop even a billing-details ask waits for the next run', async () => {
  globalThis.fetch = async () => { throw new Error('no network: the deal should not have been started'); };
  const { runInvoicing, needsBillingAsk } = await import('../lib/invoicing.js');
  assert.equal(needsBillingAsk(billingAskDeal()), true, 'fixture is a deal that needs the billing ask');
  let drafted = 0;
  const out = await runInvoicing([billingAskDeal()], { draft: async () => { drafted++; }, say: async () => {}, late: () => true, hardLate: () => true });
  assert.equal(drafted, 0);
  assert.ok(out.waiting.includes('out of time: the rest wait for the next run'));
});

test('the heartbeat passes hardLate to Invoices and names each step for the hard-stop message', () => {
  const src = readFileSync(new URL('../lib/heartbeat.js', import.meta.url), 'utf8');
  assert.match(src, /runInvoicing\(invoiceOrder\(deals\), \{[^}]*hardLate[^}]*\}\)/);
  assert.match(src, /if \(!hardLate\(\)\) try \{ report\.now = 'Invoices \(pay links\)'/);
  for (const n of ['Brand wiki', 'for the brand', 'editor replies', 'orphan scripts', 'WhatsApp morning']) assert.ok(src.includes(`report.now = '${n}'`), n);
});
