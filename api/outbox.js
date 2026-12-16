// Approvals for emails to brands.
// GET  /api/outbox                          -> drafts waiting (and failed sends)
// GET  /api/outbox?preview=<draft id>       -> the attachment (script PDF / invoice) exactly as it will be sent
// POST /api/outbox { id, action: 'send' | 'save' | 'reject', subject?, body?, to?, cc? }
// POST /api/outbox { action: 'send-standard', ids: [...] } -> send the listed standard quotes (list price, nothing asked)
// POST /api/outbox { id, action: 'send-brief' } -> file the brand message on this draft as a brief for the script writer
// POST /api/outbox { action: 'script-changes', brand, creator, feedback } -> re-send brand script notes to the script writer on Discord
// POST /api/outbox { lead, action: 'lead-approve', price? } | { lead, action: 'lead-decline' }  -> Harsh's call on a below-floor offer
import { listDrafts, saveDraft, rejectDraft, approveAndSend } from '../lib/outbox.js';
import { withRun } from '../lib/runs.js';
import { checkAuth } from '../lib/auth.js';
import { hookAllowed } from '../lib/hook.js';

// The PM's own hook secret (held by n8n, never the dashboard password) may do the few things Harsh asks Claude to do
// for him: send an approved draft and raise-and-send an invoice (Harsh, Nov 28: "that's your job not mine")
const HOOK_ACTIONS = ['send', 'script-changes', 'invoice-raise-send', 'deal-links', 'invoice-void', 'stripe-invoice', 'stripe-payments', 'stripe-identity', 'stripe-open', 'invoice-paid-outside', 'revenue-paid-before', 'invoice-platform-pdf', 'invoice-drop-manual-bank', 'client-calls-now', 'founder-todos-now', 'payment-thanks', 'video-changes', 'ack-reply', 'wa-drop-contract', 'reel-intake'];

export default async function handler(req, res) {
  const peek = req.method === 'POST' ? (typeof req.body === 'string' ? (() => { try { return JSON.parse(req.body || '{}'); } catch { return {}; } })() : req.body || {}) : {};
  if (!checkAuth(req) && !(req.method === 'POST' && HOOK_ACTIONS.includes(peek.action) && hookAllowed(req))) return res.status(401).json({ error: 'Wrong or missing password' });
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET' && req.query?.preview) {
      // The attachment exactly as it will be sent, shown in the browser
      const { previewAttachment } = await import('../lib/outbox.js');
      const a = await previewAttachment(String(req.query.preview));
      res.setHeader('Content-Type', a.mimeType || 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${String(a.filename || 'attachment.pdf').replace(/"/g, '')}"`);
      return res.status(200).send(Buffer.from(a.data, 'base64'));
    }
    if (req.method === 'GET') return res.status(200).json({ drafts: await listDrafts() });
    if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST' });
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const { id, action, subject, body: text, to, cc } = body;
    // Cancel a contract still queued for a closed WhatsApp chat (it wasn't a contract)
    if (action === 'wa-drop-contract') { const W = await import('../lib/whatsapp.js'); return res.status(200).json({ dropped: await W.dropQueuedDocs(body.match) }); }
    if (action === 'founder-todos-now') {
      const F = await import('../lib/foundertodos.js');
      try { return res.status(200).json(await F.runFounderTodos(Date.now(), { forceRemind: !!body.remind })); } catch (e) { return res.status(200).json({ error: e.message }); }
    }
    // Send the fixed payment thank-you on one paid deal, once (Emergent x Chris, Dec 9: Karan's "please confirm" went unanswered)
    if (action === 'payment-thanks') {
      const I = await import('../lib/inbox.js');
      const { openDeals } = await import('../lib/briefs.js');
      const all = await openDeals({ withClosed: true });
      const deal = all.find((d) => String(d.id).replace(/-/g, '') === String(body.dealId || '').replace(/-/g, ''));
      if (!deal) return res.status(404).json({ error: 'deal not found' });
      if (deal.stage !== 'Paid') return res.status(400).json({ error: `deal is at ${deal.stage}, not Paid` });
      return res.status(200).json({ ok: true, deal: `${deal.brand} × ${deal.creator}`, result: await I.paymentThanks(deal) });
    }
    // Hand a brand's cut notes to the editor (Video Intake to Changes, card to 8, notes on the card), once
    // (Fotor x Chris, Dec 9: Marina's Google Doc feedback was read as a plain reply and never reached the editor)
    if (action === 'video-changes') {
      const I = await import('../lib/inbox.js');
      try { return res.status(200).json({ ok: true, result: await I.sendVideoChanges({ brand: body.brand, creator: body.creator, feedback: body.feedback }) }); } catch (e) { return res.status(200).json({ error: e.message }); }
    }
    // One fixed acknowledgement (a HAND_ACKS template) on one deal's brand thread
    if (action === 'ack-reply') {
      const I = await import('../lib/inbox.js');
      const { openDeals } = await import('../lib/briefs.js');
      const deal = (await openDeals({ withClosed: true })).find((d) => String(d.id).replace(/-/g, '') === String(body.dealId || '').replace(/-/g, ''));
      if (!deal) return res.status(404).json({ error: 'deal not found' });
      return res.status(200).json({ ok: true, deal: `${deal.brand} × ${deal.creator}`, result: await I.ackReply(deal, String(body.template || '')) });
    }
    if (action === 'client-calls-now') {
      const C = await import('../lib/clientcalls.js');
      return res.status(200).json({ sent: await C.runClientCalls(Date.now(), { force: true }) });
    }
    if (action === 'stripe-due') {
      const I = await import('../lib/invoicing.js');
      return res.status(200).json(await I.setDraftDue(body.deal, Number(body.days) || I.DUE_DAYS));
    }
    if (action === 'stripe-billing') {
      const I = await import('../lib/invoicing.js');
      return res.status(200).json(await I.setBillingOnDraft(body.deal, body.billing));
    }
    if (action === 'stripe-invoice') {
      const I = await import('../lib/invoicing.js');
      // fields: lines the brand's finance team asked to see on the invoice ([{name, value}], at most 4)
      return res.status(200).json(await I.raiseInvoiceNow(body.deal, body.amount, { ...(body.note ? { forWhat: String(body.note).slice(0, 300) } : {}), fields: I.cleanExtraFields(body.fields) }));
    }
    // A wrong invoice cancelled in the creator's Stripe so a revised one can go (Harsh asks; nothing is emailed)
    if (action === 'invoice-void') {
      const I = await import('../lib/invoicing.js');
      return res.status(200).json(await I.voidDealInvoice(body.deal, body.invoice, { dry: !!body.dry }));
    }
    // Read only: a creator's paid Stripe invoices and how each was paid
    if (action === 'stripe-identity') {
      const I = await import('../lib/invoicing.js');
      return res.status(200).json(await I.creatorStripeIdentity(String(body.creator || '')));
    }
    // Harsh confirms a brand paid outside Stripe: the open invoice is marked paid (out of band) in the creator's Stripe
    if (action === 'invoice-paid-outside') {
      const I = await import('../lib/invoicing.js');
      return res.status(200).json(await I.markPaidOutside(String(body.creator || ''), String(body.invoice || ''), { dry: !!body.dry }));
    }
    // Harsh, Dec 3: a creator's brand deals from before the Stripe invoicing started, marked paid on the revenue page
    if (action === 'revenue-paid-before') {
      const R = await import('../lib/revenue.js');
      return res.status(200).json(await R.markPaidBefore(String(body.creator || ''), String(body.before || ''), { dry: !!body.dry }));
    }
    // Platform deals (Faved, creator.co) take a finalized invoice PDF uploaded on their deal page, not an email (Weglot x
    // Lindsay via Faved, Harsh Dec 3). Raised and finalized in the creator's Stripe with their payment details on it;
    // the PDF goes to Harsh on WhatsApp. Nothing is emailed to the brand.
    if (action === 'invoice-platform-pdf') {
      const I = await import('../lib/invoicing.js');
      const r = await I.invoicePdfForPlatform(body.deal, { amountUsd: body.amount, billingText: body.bill_to, stripeBankOnly: !!body.stripe_bank_only });
      let delivered = false;
      try { const W = await import('../lib/whatsapp.js'); const s = await W.sendContract({ text: `🧾 Invoice ${r.number} for ${r.deal.brand} x ${r.deal.creator}, $${r.amount}, billed to ${r.billed_to}. Upload this PDF where the brand asked.`, files: [r.pdf], label: 'invoice' }); delivered = (s.sent || 0) + (s.queued || 0) > 0; } catch (e) { console.error('platform invoice to WhatsApp', e.message); }
      return res.status(200).json({ ok: true, invoice: r.number, amount: r.amount, billed_to: r.billed_to, pdf_sent_on_whatsapp: delivered, pdf_b64: r.pdf?.data || null });
    }
    if (action === 'invoice-drop-manual-bank') {
      const I = await import('../lib/invoicing.js');
      // only a draft can change its footer: an open invoice is voided and raised again instead
      const r = await I.dropManualBankDetails(String(body.creator || ''), String(body.invoice || ''));
      return res.status(200).json({ ok: true, number: r.number, status: r.status, pdf_b64: r.pdf });
    }
    if (action === 'stripe-open') {
      const I = await import('../lib/invoicing.js');
      return res.status(200).json({ open: await I.openInvoicesReport() });
    }
    if (action === 'stripe-payments') {
      const I = await import('../lib/invoicing.js');
      return res.status(200).json({ payments: await I.creatorPayments(String(body.creator || '')) });
    }
    // Pratham's reference reel from Instagram (noocap-dm src/intake.ts → n8n "Reel intake"): a card at 3- Transcript
    if (action === 'reel-intake') {
      const R = await import('../lib/reelintake.js');
      return res.status(200).json(await R.reelIntake(body));
    }
    if (action === 'deal-links') {
      const I = await import('../lib/invoicing.js');
      return res.status(200).json(await I.setPostedLinks(body.deal, body.links));
    }
    if (action === 'invoice-raise-send') {
      const I = await import('../lib/invoicing.js');
      const mode = body.mode === 'bank' ? 'bank' : 'link';
      const out = await withRun('Send', `Invoice raised from the Invoices page (${mode === 'bank' ? 'bank details' : 'Stripe pay link'})`, () => I.raiseAndSend(body.deal, { mode }), { trigger: 'Dashboard', summarize: () => ({ did: [mode === 'bank' ? 'Invoice raised and sent with the creator\'s bank details' : 'Invoice raised in Stripe and sent to the brand with the pay link'] }) });
      return res.status(200).json(out);
    }
    if (action === 'invoice-new') {
      const I = await import('../lib/invoicing.js');
      const mode = body.mode === 'bank' ? 'bank' : 'link';
      const out = await withRun('Send', `New invoice from the Invoices page (${mode === 'bank' ? 'bank details' : 'Stripe pay link'})`, () => I.newInvoiceSend({ deal: body.deal, amount: body.amount, note: body.note, billing: body.billing, mode, newDeal: body.newDeal || null }), { trigger: 'Dashboard', summarize: (r) => ({ did: [r?.emailed === false ? `New invoice $${r?.amount} raised (${r?.number || ''}) for ${r?.billed_to || 'the brand'}, pay link handed back to forward` : `New invoice $${r?.amount} raised and sent to ${r?.billed_to || 'the brand'}`] }) });
      return res.status(200).json(out);
    }
    if (action === 'deal-billing') {
      const I = await import('../lib/invoicing.js');
      return res.status(200).json(await I.setDealBilling(body.deal, body.billing || {}));
    }
    if (action === 'script-changes') {
      const I = await import('../lib/inbox.js');
      return res.status(200).json(await I.resendScriptChanges({ brand: body.brand, creator: body.creator, feedback: body.feedback, addNote: body.addNote !== false, videoUrl: body.videoUrl || null }));
    }
    if (action === 'lead-approve' || action === 'lead-decline') {
      if (!body.lead) return res.status(400).json({ error: 'lead required' });
      const L = await import('../lib/leads.js');
      return res.status(200).json(action === 'lead-approve' ? await L.approveLead(body.lead, body.price) : await L.declineLead(body.lead));
    }
    if (!id) return res.status(400).json({ error: 'id required' });
    if (action === 'send-brief') {
      // File the brand message on this draft as a brief: video card + Discord ping to the script writer
      const { readDraftById } = await import('../lib/outbox.js');
      const d = await readDraftById(id);
      const B = await import('../lib/briefs.js');
      return res.status(200).json(await B.briefFromText({ text: d.context, subject: d.subject, dealId: d.dealId, threadId: d.threadId, creator: d.creator }));
    }
    if (action === 'send-standard') {
      const { sendStandardQuotes } = await import('../lib/outbox.js');
      const out = await withRun('Send', `Send ${(body.ids || []).length} standard quotes`, () => sendStandardQuotes(body.ids), { trigger: 'Dashboard', summarize: (r) => ({ did: [`Sent ${r.sent.length} standard quotes`] }) });
      return res.status(200).json(out);
    }
    // An edit by hand before sending (or saving) is a correction: learn from it. A reject with a reason is one too.
    const learnFrom = async (label) => {
      try {
        const { readDraftById } = await import('../lib/outbox.js');
        const L = await import('../lib/lessons.js');
        const d = await readDraftById(id);
        const T = await import('../lib/testbank.js');
        if (label === 'reject') { if (String(body.reason || '').trim()) { const r = await L.learn({ correction: `Harsh rejected this ${d.kind || ''} email${d.brand ? ` to ${d.brand}` : ''} because: ${body.reason}\n\nThe email:\n${String(d.body || '').replace(/<br\s*\/?>/g, '\n').slice(0, 1500)}`, source: 'Draft rejected', example: `${d.brand || ''} ${d.kind || ''}`.trim() }); await T.caseFromDraft(d, r, { source: 'Draft rejected', reason: body.reason }); } return; }
        if (text && L.changedEnough(d.body, text)) await T.caseFromDraft(d, await L.learn({ correction: `Harsh rewrote a ${d.kind || ''} email${d.brand ? ` to ${d.brand}` : ''} before sending.\nBefore:\n${String(d.body || '').replace(/<br\s*\/?>/g, '\n').slice(0, 1200)}\nAfter:\n${String(text).replace(/<br\s*\/?>/g, '\n').slice(0, 1200)}`, source: 'Draft edit', example: `${d.brand || ''} ${d.kind || ''}`.trim() }), { source: 'Draft edit', after: text });
      } catch { /* learning is best-effort */ }
    };
    if (action === 'reject') { await learnFrom('reject'); await rejectDraft(id); return res.status(200).json({ ok: true }); }
    if (action === 'save') { await saveDraft(id, { subject, body: text, to, cc }); return res.status(200).json({ ok: true }); }
    if (action === 'send') {
      await learnFrom('send');
      const out = await withRun('Send', `Send: ${subject || id}`, () => approveAndSend(id, { subject, body: text, to, cc }), { trigger: 'Dashboard', summarize: () => ({ did: [`Sent to ${to || 'brand'}${subject ? ' · ' + subject : ''}`] }) });
      return res.status(200).json(out);
    }
    return res.status(400).json({ error: 'action must be send, save or reject' });
  } catch (e) {
    return res.status(502).json({ error: String(e.message || e).slice(0, 300) });
  }
}
