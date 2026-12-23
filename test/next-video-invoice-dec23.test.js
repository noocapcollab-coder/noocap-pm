import test from 'node:test';
import assert from 'node:assert/strict';
import { nextVideoDue } from '../lib/invoicing.js';

const base = { invoiceRequested: true, stage: 'Posted', postedLinks: 'Instagram: https://www.instagram.com/reel/x/', finalRate: 1900 };
test('the second video of a 2 x $950 deal is invoiced once the first is paid (SpeakOn x Chris, Dec 23)', () => {
  assert.equal(nextVideoDue(base, [{ part: 'final', id: 'in_1', status: 'paid', amount: 950 }]), true);
  assert.equal(nextVideoDue({ ...base, finalRate: 950 }, [{ part: 'final', id: 'in_1', status: 'paid', amount: 950 }]), false);
  assert.equal(nextVideoDue(base, [{ part: 'final', id: 'in_1', status: 'sent', amount: 950 }]), false);
  assert.equal(nextVideoDue({ ...base, invoiceRequested: false }, [{ part: 'final', id: 'in_1', status: 'paid', amount: 950 }]), false);
});

test('"Send With Invoice" text lands before the sign-off of the invoice email', async () => {
  const { withExtra } = await import('../lib/invoicing.js');
  const out = withExtra("Hi Cassie,\n\nHere is the invoice.\n\nYou can pay here: {{invoice_link}}\n\nBest,\nChris's Team", 'Instagram ad code: abc');
  assert.match(out, /pay here: \{\{invoice_link\}\}\n\nInstagram ad code: abc\n\nBest,\nChris's Team$/);
});

test('a next-video invoice is first in the invoicing queue', async () => {
  const { invoiceOrder } = await import('../lib/invoicing.js');
  const ready = { id: 'b', stage: 'Posted', invoiceRequested: true, postedLinks: 'https://x.com/a', finalRate: 1900, stripeInvoices: 'final | in_1 | paid | 950' };
  const other = { id: 'a', stage: 'Posted', invoiceRequested: true, postedLinks: '', finalRate: 500 };
  assert.equal(invoiceOrder([other, ready])[0].id, 'b');
});
