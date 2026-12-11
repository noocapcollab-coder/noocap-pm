// Bug hunter (Dec 11): 158f0ce made a posted sponsor video send its invoice on its own (runInvoicing step 4), but it
// called approveAndSend, Harsh's own Send. An invoice email already waiting in Approvals as "Needs you" (a made-up
// amount, a claim nobody confirmed, a second-reader flag) would leave the moment the deal reached Posted with its link.
// The PM sending on its own goes through autoSend, so a flagged draft stays in Approvals (rule 63).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rtx = (s) => ({ type: 'rich_text', rich_text: [{ plain_text: s, text: { content: s } }] });

function invoicePage(status, why) {
  return { id: 'inv-draft', url: 'https://app.notion.com/invdraft', created_time: '2026-12-11T00:00:00.000Z', properties: {
    Subject: { type: 'title', title: [{ plain_text: 'Re: Paid Collaboration with Acme' }] },
    Status: { type: 'select', select: { name: status } }, Kind: { type: 'select', select: { name: 'Invoice' } },
    Attach: { type: 'select', select: { name: 'None' } }, To: rtx('brand@acme.com'), Why: rtx(why),
    Body: rtx('Hi Sam,\n\nHere is the invoice for $1,000. You can pay here: {{invoice_link}}\n\nBest,\nChris\'s Team'),
    Creator: { type: 'select', select: { name: 'Chris' } }, 'Stripe Invoice': rtx('final|in_TEST123'),
    Deal: { type: 'relation', relation: [{ id: 'deal-1' }] }, Error: rtx(''),
  } };
}

function mock(calls, page) {
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    const body = opts.body ? JSON.parse(opts.body) : null;
    calls.push({ url: u, method: opts.method, body });
    const ok = (j) => ({ ok: true, status: 200, json: async () => j, text: async () => JSON.stringify(j) });
    if (u.includes('/query')) return ok({ results: [] });
    if (u.endsWith('/pages/inv-draft') && opts.method === 'PATCH') {
      for (const [k, v] of Object.entries(body.properties || {})) if (v.rich_text) page.properties[k] = { type: 'rich_text', rich_text: v.rich_text.map((t) => ({ plain_text: t.text?.content || '', text: t.text })) };
      return ok(page);
    }
    if (u.endsWith('/pages/inv-draft')) return ok(page);
    if (u.includes('/pages/deal-1')) return ok({ id: 'deal-1', properties: { 'Stripe Invoices': rtx('final|in_TEST123|draft|1000') } });
    return ok({});
  };
}

test('the Posted auto-send keeps a "Needs you" invoice email in Approvals and sends nothing', async () => {
  const { sendRaisedInvoice } = await import('../lib/invoicing.js');
  const calls = [];
  mock(calls, invoicePage('Draft', 'Needs you: it quotes the brand $3,000, a price that is not in this deal · Invoice for $3000'));
  const r = await sendRaisedInvoice('inv-draft', 'deal-1');
  assert.equal(r?.held, true);
  assert.notEqual(r?.sent, true);
  assert.ok(!calls.some((c) => /n8n|gmail|railway|stripe\.com/i.test(c.url)), calls.map((c) => c.url).join(' '));
  assert.ok(!calls.some((c) => c.body?.properties?.Status), 'the draft status is left alone');
});

test('an invoice email that already went is marked sent on the deal, not reported as a failure', async () => {
  const { sendRaisedInvoice } = await import('../lib/invoicing.js');
  const calls = [];
  mock(calls, invoicePage('Sent', 'Invoice for $1000'));
  const r = await sendRaisedInvoice('inv-draft', 'deal-1');
  assert.equal(r?.already, true);
  const mark = calls.find((c) => c.method === 'PATCH' && c.url.includes('deal-1'));
  assert.match(JSON.stringify(mark?.body || {}), /in_TEST123 \| sent/);
});

test('runInvoicing sends the posted invoice through the auto path, never as Harsh\'s tap', () => {
  const src = readFileSync(new URL('../lib/invoicing.js', import.meta.url), 'utf8');
  assert.match(src, /raiseAndSend\(deal\.id, \{ mode: 'link', auto: true \}\)/);
});
