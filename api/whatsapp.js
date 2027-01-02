// WhatsApp webhook · GET (Meta's one-time check) and POST (messages and button taps from Harsh / Pratham)
// Meta > WhatsApp > Configuration > Webhook: Callback URL https://<your app>/api/whatsapp, Verify token = WA_VERIFY_TOKEN,
// then subscribe to the "messages" field.
import {
  waOn, personByNumber, loadState, saveState, sendText, sendButtons, sendDigest, markRead, keepTyping, endTyping, validSignature,
  draftCard, draftButtons, windowOpen, sentId, catchUp, flushPending,
} from '../lib/whatsapp.js';
import { looksLikeCutNotes as looksLikeCutNotesSync } from '../lib/inbox.js';
import { codeTokens, postLinks } from '../lib/adcodes.js';
import { reelLinks, onlyCreator, creatorIn, stickyCreator, waitingReels, addReels, NAMES, takenLinks, claimOwner, creatorSwitch, groupReels, missedLinks, reelContext } from '../lib/reelwa.js';

export const config = { api: { bodyParser: false } };

async function rawBody(req) {
  if (typeof req.rawBody === 'string' || Buffer.isBuffer(req.rawBody)) return [Buffer.from(req.rawBody)];
  const chunks = [];
  try { for await (const c of req) chunks.push(Buffer.from(c)); } catch { /* already read */ }
  if (chunks.length) return [Buffer.concat(chunks)];
  // The platform parsed the body already: rebuild it the way Meta writes JSON (non-ASCII as \uXXXX, slashes escaped)
  const b = req.body;
  if (typeof b === 'string') return [Buffer.from(b)];
  if (b && typeof b === 'object') {
    const plainJson = JSON.stringify(b);
    const ascii = plainJson.replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
    return [Buffer.from(plainJson), Buffer.from(ascii), Buffer.from(ascii.replace(/\//g, '\\/'))];
  }
  return [Buffer.alloc(0)];
}

async function logProblem(event, details) {
  try {
    const { log } = await import('../lib/briefs.js');
    await log({ event, outcome: 'Error', email: { messageId: '' }, details, area: 'System' });
  } catch { /* ignore */ }
}

// Keep working after answering Meta (it wants a fast 200), using Vercel's waitUntil when available
async function later(fn) {
  if (!process.env.VERCEL) return true;
  try {
    const { waitUntil } = await import('@vercel/functions');
    waitUntil(fn());
    return false;
  } catch {
    return true; // run inline
  }
}

async function withDeadline(m, run) {
  let done = false;
  const timer = setTimeout(async () => {
    if (done) return;
    try { const p = personByNumber(m.from); if (p) await sendText(p.number, "⚠️ That one took too long and I couldn't finish it. Send it again and I'll pick it up."); } catch { /* nothing more to do */ }
  }, 280000);
  try { return await run; } finally { done = true; clearTimeout(timer); }
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const q = req.query || {};
    if (q['hub.mode'] === 'subscribe' && q['hub.verify_token'] && q['hub.verify_token'] === process.env.WA_VERIFY_TOKEN) return res.status(200).send(String(q['hub.challenge'] || ''));
    if ('check' in q) return res.status(200).json({ configured: waOn(), people: (process.env.WA_NUMBERS || '').split(',').filter(Boolean).length, secret: !!process.env.WA_APP_SECRET });
    return res.status(403).send('Forbidden');
  }
  if (req.method !== 'POST') return res.status(405).end();

  const candidates = await rawBody(req);
  const raw = candidates.find((c) => c.length && validSignature(c, req.headers['x-hub-signature-256']));
  if (!raw) {
    const empty = !candidates.some((c) => c.length);
    console.error('WhatsApp webhook:', empty ? 'empty body' : 'bad signature');
    await logProblem(`WhatsApp webhook rejected (${empty ? 'empty body' : 'signature did not match'})`, 'Check WA_APP_SECRET in Vercel matches the App Secret in Meta (App settings > Basic).');
    return res.status(empty ? 200 : 401).end();
  }
  let payload;
  try { payload = JSON.parse(raw.toString('utf8')); } catch { return res.status(200).end(); }

  const incoming = [];
  for (const e of payload.entry || []) for (const ch of e.changes || []) for (const m of ch.value?.messages || []) incoming.push(m);
  if (!incoming.length) return res.status(200).end(); // delivery / read receipts
  const { rememberWaba } = await import('../lib/whatsapp.js');

  // Side by side, so messages that arrive in one delivery can see each other and be read as one (readBurst)
  // A run that is cut off by the time limit used to leave the message with no answer at all (Higgsfield × Chris,
  // Nov 16, 12:15: timed out after 60 s, Harsh got nothing). The limit is now 300 s, and a message still running
  // near the limit tells Harsh it didn't finish instead of going quiet.
  const work = async () => { rememberWaba(payload).catch((e) => console.error('WhatsApp account id', e.message)); await Promise.all(incoming.map((m) => withDeadline(m, handleMessage(m)).catch((err) => console.error('WhatsApp message failed', err.message)))); };
  const inline = await later(work);
  if (inline) await work();
  return res.status(200).end();
}

const BURST_MS = 20000;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
// Typed messages from one person within 20 seconds of each other are one message. Returns { yield } when a newer
// message in the burst will handle this one, or { text } with the whole burst joined (oldest first, forwards first).
export function burstOf(messages, mine) {
  const t0 = Date.parse(mine.at);
  const near = messages.filter((x) => x.role === 'user' && x.wa && !x.meta && !x.file && typeof x.content === 'string' && Math.abs(Date.parse(x.at) - t0) <= BURST_MS);
  if (near.length < 2) return {};
  const order = (a, b) => Date.parse(a.at) - Date.parse(b.at) || (b.fwd ? 1 : 0) - (a.fwd ? 1 : 0) || String(a.wa).localeCompare(String(b.wa));
  near.sort(order);
  const lead = [...near].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || String(a.wa).localeCompare(String(b.wa))).pop();
  if (lead.wa !== mine.wa) return { yield: true };
  return { text: near.map((x) => x.content).join('\n\n'), fwd: near.some((x) => x.fwd) };
}
async function readBurst(person, mine) {
  try {
    await pause(4000);
    let fresh = await loadState(person, { fresh: true });
    // Two messages saved at the same moment can overwrite each other: put ours back before the others look
    if (!fresh.messages.some((x) => x.wa === mine.wa)) { fresh.messages.push(mine); fresh.messages.sort((a, b) => Date.parse(a.at || 0) - Date.parse(b.at || 0)); await saveState(fresh); }
    await pause(3500);
    fresh = await loadState(person, { fresh: true });
    if (!fresh.messages.some((x) => x.wa === mine.wa)) fresh.messages.push(mine);
    const b = burstOf(fresh.messages, mine);
    return b.text ? { ...b, messages: fresh.messages } : b;
  } catch (e) { console.error('WhatsApp burst', e.message); return {}; }
}

const say = async (st, text) => { await sendText(st.person.number, text); st.messages.push({ role: 'assistant', content: text, meta: 'wa', at: new Date().toISOString() }); };

// The message is fully handled (answered, handed to a newer message in its burst, or ignored): stop its "typing…"
async function handleMessage(m) {
  try { return await handleOne(m); } finally { endTyping(m.id); }
}

async function handleOne(m) {
  const person = personByNumber(m.from);
  if (!person) { console.log('WhatsApp: ignored message from unknown number', m.from); return; }
  const st = await loadState(person);
  if (st.messages.some((x) => x.wa === m.id)) return; // Meta retried a message we already have
  const at = new Date(Number(m.timestamp || Date.now() / 1000) * 1000).toISOString();

  // What they sent: a typed message, a reply-button tap, or the template's "Show me"
  let text = '', button = '', file = null, caption = '';
  if (m.type === 'text') text = m.text?.body || '';
  else if (m.type === 'interactive') button = m.interactive?.button_reply?.id || m.interactive?.list_reply?.id || '';
  else if (m.type === 'button') button = m.button?.payload || 'DIGEST';
  else if (m.type === 'document' || m.type === 'image') {
    const f = m[m.type] || {};
    file = { mediaId: f.id, filename: f.filename || (m.type === 'image' ? 'image.jpg' : 'file'), mime: f.mime_type || '' };
    caption = f.caption || '';
    text = f.caption ? `${f.caption}\n(sent a file: ${file.filename})` : `(sent a file: ${file.filename})`;
    // A screenshot is read, so its words count like typed text: bank or PayPal details for an invoice, a brand's message,
    // an address (Harsh, Nov 5: "if I share a screenshot of the bank details, can you read it?"). The file still goes
    // with any email it is attached to.
    if (m.type === 'image') {
      try {
        const W = await import('../lib/whatsapp.js');
        const got = await W.downloadMedia(f.id);
        const { claude, HAIKU } = await import('../lib/claude.js');
        const r = await claude({ _job: 'whatsapp', model: HAIKU, max_tokens: 800, messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: /^image\/(png|jpeg|gif|webp)$/.test(got.mimeType) ? got.mimeType : 'image/jpeg', data: got.data } },
          { type: 'text', text: 'Copy out all the text in this screenshot exactly as written (names, numbers, IBAN, account and routing numbers, emails, addresses), one item per line. No commentary.' },
        ] }] });
        const read = (r.content || []).map((c) => c.text || '').join('').trim();
        if (read) text = `${f.caption ? f.caption + '\n' : ''}(sent a screenshot; the text in it reads:)\n${read.slice(0, 3000)}`;
      } catch (e) { console.error('WhatsApp screenshot read', e.message); }
    }
  }
  else text = `(sent a ${m.type})`;
  const label = button ? `[tapped ${m.interactive?.button_reply?.title || m.button?.text || button}]` : text;
  // The chat had gone quiet for over 24 hours, so alerts in between could not be delivered: after answering,
  // send what they missed. Measured from the last thing we managed to send them.
  const wasClosed = !windowOpen(st);
  const lastSent = [...st.messages].reverse().find((x) => x.role === 'assistant' && x.at && x.meta !== 'pending-doc')?.at || null;
  const forwardedMsg = !!(m.context?.forwarded || m.context?.frequently_forwarded);
  const mine = { role: 'user', content: label, wa: m.id, at, ...(button ? { meta: 'button' } : {}), ...(file ? { file } : {}), ...(forwardedMsg ? { fwd: true } : {}), ...(m.context?.id ? { swipe: true } : {}) };
  st.messages.push(mine);
  await saveState(st); // saved first, so a retry from Meta is recognised
  markRead(m.id).catch(() => {});
  keepTyping(person.number, m.id);

  // Messages sent together are read together (Harsh, Nov 13: a forwarded note with "Brad x promo cut changes" right
  // after it was handled as two messages, so the notes went to the wrong deal and the label became a brand reply).
  // Every plain typed message waits a few seconds; the newest message of the burst handles all of them as one.
  let burstFwd = false;
  if (m.type === 'text' && !m.context?.id) {
    const b = await readBurst(person, mine);
    if (b.yield) return;
    if (b.text) { text = b.text; burstFwd = b.fwd; st.messages = b.messages; }
  }

  // A swipe-reply to one of our draft cards: whatever they typed is the change to make to that email
  const replyTo = m.context?.id ? st.messages.find((x) => x.wid && x.wid === m.context.id) : null;
  const quoted = replyTo?.draft ? replyTo : null;

  const forwarded = forwardedMsg || burstFwd;
  try {
    if (button) await onButton(st, button);
    else if (quoted && file) { await attachFileToDraft(quoted.draft, file); await say(st, `📎 Attached *${file.filename}* to that email. It goes with it when you tap Send.`); if (text && !/^\(sent a file: /.test(text)) await applyEdit(st, quoted.draft, text.replace(/\n?\(sent a file: [^)]*\)$/, '').trim()); }
    else if (replyTo?.meta === 'reject-why' && text) await learnFromReject(st, replyTo, text);
    else if (quoted && text) await applyEdit(st, quoted.draft, text);
    // Reference reels for a creator's board (Dec 16): an Instagram reel link, or the creator's name on its own
    else if (!file && !quoted && reelLinks(text).length) await onReels(st, text, label);
    // A swipe-reply to "which brand is this signed contract for?" answers that question first: it was read as the answer
    // to an older Luma AI question and became a draft waiting in Approvals instead of the signed contract going out
    // (Harsh, Nov 21: "there's no need of approval")
    else if (!file && text && replyTo?.meta === 'contract-ask' && replyTo.file && await signedContract(st, replyTo.file, text, true)) { /* the brand named for that contract */ }
    // Signed contracts come before older brand questions, unless Harsh swiped on that question itself: a dropped
    // contract and the brand name for a waiting contract were both read as the answer to an open Luma AI question
    // (Nov 21), so the contract never went out
    else if (replyTo?.meta !== 'info-ask' && file && m.type === 'document' && await signedContract(st, file, caption)) { /* sent to the brand, or asked which brand */ }
    else if (replyTo?.meta !== 'info-ask' && !file && text && pendingContract(st) && await signedContract(st, pendingContract(st), text, true)) { /* the brand named for the waiting contract */ }
    // The contract question was the last thing asked and the answer still names no single deal: ask again here. The chat
    // brain answered instead on Dec 7 ("drafted and waiting in Approvals") and no draft existed
    else if (!file && text && !quoted && replyTo?.meta !== 'info-ask' && pendingContract(st) && [...st.messages].reverse().find((x) => x.role === 'assistant')?.meta === 'contract-ask') {
      const f = pendingContract(st);
      const ask = `📎 I still can't tell which deal *${f.filename}* is for, so nothing has been sent. Reply with the brand and the creator (e.g. "Luma AI Lindsay"), or swipe-reply to this with the brand.`;
      const sentAsk = await sendText(st.person.number, ask);
      st.messages.push({ role: 'assistant', content: ask, meta: 'contract-ask', file: f, creator: contractAskCreator(st, f), wid: sentId(sentAsk), at: new Date().toISOString() });
    }
    else if (infoAskFor(st, replyTo, text) && (text || file)) {
      const ask = infoAskFor(st, replyTo, text);
      // Harsh, Dec 17: "a WhatsApp message only answers the question it replies to" came back 5 times, each time with a
      // new kind of unrelated message (a link, "Okay", "Hi", a question). Whatever it is, a message that neither swipes
      // onto the ask nor names the brand is checked with him first instead of being guessed at.
      if (answerIsSure(ask, replyTo, text, file)) await answerInfoAsk(st, ask, text, file);
      else await confirmAnswer(st, ask, text, file);
    }
    // "How many videos did we add today / for Lindsay this week" is counted, never read off the posting schedule (Harsh, Dec 22)
    else if (!file && !quoted && !replyTo && onlyCreator(text) && !['contract-ask', 'edit-ask', 'info-ask'].includes([...st.messages].reverse().find((x) => x.role === 'assistant')?.meta)) await onReelCreator(st, onlyCreator(text));
    // "All of it added?" + "Now lindsay" while reels are being sent: the name switches the board, the rest is answered
    else if (!file && !quoted && !replyTo && stickyCreator(st.messages) && creatorSwitch(text)) {
      const sw = creatorSwitch(text);
      await onReelCreator(st, sw.creator);
      if (sw.rest) await onText(st, sw.rest);
    }
    // A link and nothing else names no deal: say what it is and ask, never guess a deal from the alerts above it (Nov 30)
    else if (!file && !quoted && isBareLink(text)) await onBareLink(st, text)
    else if (text && !quoted && [...st.messages].reverse().find((x) => x.role === 'assistant')?.meta !== 'edit-ask' && await maybeNewDeal(st, text, forwarded)) { /* handled */ }
    else if (file && /^\(sent a file: /.test(text)) await say(st, `📎 Got *${file.filename}*. Tell me what to do with it, e.g. "send this to Atoms × Lindsay" and I'll put the email with this file attached in the brand's thread for you to approve.`);
    else await onText(st, text, replyTo?.content || '');
  } catch (e) {
    await say(st, `⚠️ ${String(e.message || e).slice(0, 300)}`).catch(() => {});
  }
  if (wasClosed && lastSent && !(button === 'DIGEST' || /^(show me|pending|digest)/i.test(text.trim()))) {
    try { await catchUp(st, lastSent); } catch (e) { console.error('WhatsApp catch-up failed', e.message); }
  }
  // Contracts that arrived while the chat was closed or quiet come through now, file and all
  try { await flushPending(st); } catch (e) { console.error('WhatsApp pending contracts failed', e.message); }
  await saveState(st);
}

async function onButton(st, id) {
  const [action, arg] = String(id).split(':');
  if (action === 'DIGEST' || action === 'digest') { await sendDigest(st); return; }
  if (action === 'why') {
    const [code, draftId] = String(arg || '').split('|');
    const REASONS = { info: 'it had wrong or invented information (facts, dates, amounts, links that are not in the conversation)', person: 'it went to the wrong person or the wrong thread', none: 'the email was not needed (already answered, nothing to say, or not ours to send)' };
    await learnFromReject(st, { rejected: draftId, resolved: null }, REASONS[code] || code);
    return;
  }
  if (action === 'ansyes' || action === 'ansno') {
    const p = [...st.messages].reverse().find((x) => x.meta === 'answer-confirm' && String(Date.parse(x.askAt)) === arg && !x.resolved);
    const ask = p && st.messages.find((x) => x.meta === 'info-ask' && x.at === p.askAt);
    if (!p || !ask) { await say(st, 'That question was already handled.'); return; }
    p.resolved = action;
    if (action === 'ansyes') await answerInfoAsk(st, ask, p.text, p.file);
    else await say(st, `OK, I didn't use it. ${ask.infoAsk?.brand || 'The brand'} still needs the ${ask.infoAsk?.need || 'answer'}: swipe-reply to my question with it when you have it.`);
    return;
  }
  if (action === 'catchup') { const { catchUpList } = await import('../lib/whatsapp.js'); await catchUpList(st, new Date(Number(arg) || Date.now() - 864e5).toISOString()); return; }
  if (action === 'send') {
    const { approveAndSend, readDraftById } = await import('../lib/outbox.js');
    const { withRun } = await import('../lib/runs.js');
    const d = await readDraftById(arg);
    await withRun('Send', `Send: ${d.subject || arg}`, () => approveAndSend(arg), { trigger: 'WhatsApp', summarize: () => ({ did: [`Sent to ${d.to || 'brand'} from WhatsApp`] }) });
    await say(st, `✅ Sent to ${d.to}${d.subject ? ` · "${d.subject}"` : ''}`);
    return;
  }
  if (action === 'reject') {
    const { rejectDraft, readDraftById } = await import('../lib/outbox.js');
    // Never say "Nothing was sent" about an email that already went (a Send tapped just before this Reject)
    const before = await readDraftById(arg).catch(() => null);
    if (before?.status === 'Sent') { await say(st, `⚠️ Too late to reject: this email was already sent to ${before.to || 'the brand'}${before.subject ? ` · "${before.subject}"` : ''}. Tell me what to send to correct it.`); return; }
    await rejectDraft(arg);
    // One tap tells the PM what was wrong, so it learns without anyone typing (or swipe-reply with your own words)
    const r = await sendButtons(st.person.number, '✖️ Rejected. Nothing was sent.\nWhat was wrong? Tap one, or swipe-reply with your own words, and I won\'t make that mistake again.', [
      { id: `why:info|${arg}`, title: 'Wrong info' }, { id: `why:person|${arg}`, title: 'Wrong person/thread' }, { id: `why:none|${arg}`, title: 'Not needed' },
    ]);
    st.messages.push({ role: 'assistant', content: '✖️ Rejected. Nothing was sent.', meta: 'reject-why', rejected: arg, wid: sentId(r), at: new Date().toISOString() });
    return;
  }
  if (action === 'edit') {
    const { readDraftById } = await import('../lib/outbox.js');
    const d = await readDraftById(arg);
    if (d.status !== 'Draft') { await say(st, `This email is already ${String(d.status || 'gone').toLowerCase()}.`); return; }
    await sendText(st.person.number, `*${d.subject}*\nTo: ${d.to || '⚠️ no address yet'}${d.cc ? '\nCc: ' + d.cc : ''}\n\n${d.body}`);
    const ask = "✏️ What should change? Tell me in your own words (e.g. \"say the videos stay up for 30 days\") or paste the whole new email. Send *cancel* to leave it as it is.";
    await sendText(st.person.number, ask);
    // Saved on the chat itself (the webhook keeps no memory between messages), so the next message is read as the change
    st.messages.push({ role: 'assistant', content: ask, meta: 'edit-ask', draft: arg, at: new Date().toISOString() });
    return;
  }
  if (action === 'full') {
    const { readDraftById } = await import('../lib/outbox.js');
    const d = await readDraftById(arg);
    if (d.status !== 'Draft') { await say(st, `This email is already ${String(d.status || 'gone').toLowerCase()}.`); return; }
    await sendText(st.person.number, `*${d.subject}*\nTo: ${d.to}${d.cc ? '\nCc: ' + d.cc : ''}${d.attach && d.attach !== 'None' ? '\n📎 ' + d.attach : ''}\n\n${d.body}`);
    await sendButtons(st.person.number, 'Send this one?', draftButtons(arg).filter((b) => !b.id.startsWith('full:')));
    st.messages.push({ role: 'assistant', content: `(full email shown: ${d.subject})\n${d.body}`.slice(0, 1500), meta: 'draft', at: new Date().toISOString() });
    return;
  }
  if (action === 'yes' || action === 'no') { await resolvePending(st, action === 'yes'); return; }
  if (action === 'dealok' || action === 'dealwa') { await fileNewDeal(st, 'WhatsApp'); return; }
  if (action === 'dealmail') { await fileNewDeal(st, 'Email'); return; }
  if (action === 'moreyes') { await addMoreVideos(st); return; }
  if (action === 'moreno') { const p = pendingMore(st); if (p) p.resolved = 'cancelled'; await say(st, 'OK, I didn\'t add anything.'); return; }
  if (action === 'noteson') { await sendScriptNotes(st); return; }
  if (action === 'vidnoteson') { await sendVideoNotes(st); return; }
  if (action === 'notesno') { const p = pendingNotes(st); if (p) p.resolved = 'cancelled'; await say(st, 'OK, I didn\'t send it.'); return; }
  if (action === 'invpick') { const W = await import('../lib/wainvoice.js'); await W.pickInvoice(st, String(id).slice('invpick:'.length)); return; }
  if (action === 'invpage') { const W = await import('../lib/wainvoice.js'); await W.startInvoice(st, Number(arg) || 0); return; }
  if (action === 'invgo') { const W = await import('../lib/wainvoice.js'); await W.finishInvoice(st, arg); return; }
  if (action === 'dealwho') { await askWhose(st); return; }
  if (action === 'dealno') { const p = pendingDeal(st); if (p) p.resolved = 'cancelled'; await say(st, 'OK, I left it. Nothing was filed.'); return; }
  await say(st, "I didn't recognise that button. Ask me in a message instead.");
}

// Confirm or cancel the latest change the PM proposed (tokens live on the saved message, never in the button)
async function resolvePending(st, confirm) {
  const msg = [...st.messages].reverse().find((x) => x.role === 'assistant' && Array.isArray(x.pending) && x.pending.length && !x.resolved);
  if (!msg) { await say(st, 'There is no change waiting for a yes.'); return; }
  const { ask } = await import('../lib/ask.js');
  // Every change listed in the message, not just the first one
  const replies = [];
  if (confirm) { for (const pnd of msg.pending) { const r = await ask({ channel: 'whatsapp', save: false, chatId: st.chatId, messages: [], confirm: pnd.token }); replies.push(r.data.reply || r.data.error || 'Done.'); } }
  else { const r = await ask({ channel: 'whatsapp', save: false, chatId: st.chatId, messages: [], cancel: true }); replies.push(r.data.reply || r.data.error || 'Cancelled.'); }
  msg.resolved = confirm ? 'confirmed' : 'cancelled';
  await say(st, [...new Set(replies)].join('\n'));
}

async function onText(st, text, quotedText = '') {
  const t = text.trim();
  // Invoices in a few taps: "invoice" opens the pick-list, an open setup takes the answer to its question,
  // "uploaded <brand>" marks a platform invoice as sent
  {
    const W = await import('../lib/wainvoice.js');
    const pd = (await import('../lib/postdates.js')).parseDateCommand(t);
    if (pd) { const P = await import('../lib/postdates.js'); const r = await P.setDateFromChat(pd).catch((e) => ({ error: e.message })); await say(st, r.error ? `I couldn't set it: ${r.error}` : `✅ *${r.title}* (${r.creator}) now posts on ${r.day}${r.before ? ` (was ${r.before})` : ''}. It shows on the calendar now.`); return; }
    if (W.isInvoiceCommand(t)) { await W.startInvoice(st); return; }
    const q = W.quickInvoice(t);
    if (q) { await W.quickStart(st, q); return; }
    const up = W.uploadedCommand(t);
    if (up) { await W.markUploaded(st, up); return; }
    const inv = W.pendingInvoice(st);
    if (inv && inv.missing) { await W.answerInvoice(st, inv, t); return; }
  }
  // We asked whose new deal it is: a creator's name files it
  const p = pendingDeal(st);
  if (p && t.length < 40) {
    const { BOARDS } = await import('../lib/tools.js');
    const c = BOARDS.map((b) => b.creator).find((n) => n.toLowerCase().startsWith(t.toLowerCase().replace(/[^a-z]/g, '').slice(0, 4)) && t.length >= 3);
    if (c) {
      p.creator = c; p.whose = false; p.dealId = null;
      await sendButtons(st.person.number, `OK, *${p.brand} × ${c}*. Where is the brand handled?\n*WhatsApp* = ${c} deals with them, I never email the brand. *Email* = we run it from our inbox.`, [{ id: 'dealwa', title: '✅ File · WhatsApp' }, { id: 'dealmail', title: '📧 File · Email' }, { id: 'dealno', title: '✖️ Not a deal' }]);
      return;
    }
    if (/^(cancel|no|stop|leave it)\.?$/i.test(t)) { p.resolved = 'cancelled'; await say(st, 'OK, nothing was filed.'); return; }
  }
  // More videos waiting for a tap: a follow-up naming the creator or the total ("This Lindsay x Higgfield we have total
  // 4 video deals", sent right after the list) fills them in instead of starting something new
  const pm = pendingMore(st);
  if (pm && t.length < 200 && Date.now() - Date.parse(pm.at) < 30 * 6e4) {
    const { BOARDS } = await import('../lib/tools.js');
    const words = t.toLowerCase();
    const c = BOARDS.map((b) => b.creator).find((n) => new RegExp(`\\b${n.toLowerCase().split(' ')[0].slice(0, 5)}`).test(words));
    const W = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
    const cm = words.match(/\b(\d+|one|two|three|four|five|six|seven|eight)\s+(?:more\s+|new\s+)?(?:videos?|reels?)\b/);
    const total = cm ? Number(W[cm[1]] || cm[1]) : 0;
    if (/^(cancel|no|stop|leave it)\.?$/i.test(t)) { pm.resolved = 'cancelled'; await say(st, 'OK, I didn\'t add anything.'); return; }
    if (c || total) {
      if (c) pm.creator = c;
      if (total) pm.missing = Math.max(0, total - (pm.videos || []).length);
      await showMore(st, pm);
      return;
    }
  }
  // We asked whose script feedback it is (or the creator was wrong): a creator's name sets it
  const pn = pendingNotes(st);
  // "it's video changes to the editor" / "script": Harsh says which kind the notes are. Saying it is the instruction,
  // so video changes go straight to the editor (Nov 22: this reply was ignored and the Inworld notes never reached Prabal)
  if (pn && t.length < 120 && /\b(video|editor|edit|cut)\b/i.test(t) && !/\bscript\b/i.test(t)) { pn.video = true; if (pn.creator) await sendVideoNotes(st); else { await saveState(st); await say(st, 'Whose video is it? Reply with the creator\'s name.'); } return; }
  if (pn && t.length < 60 && /\bscript\b/i.test(t) && pn.video) { pn.video = false; await sendNotesButtons(st, pn, `✏️ *Script feedback: ${pn.brand} × ${pn.creator || 'whose?'}*`); return; }
  if (pn && t.length < 40) {
    const { BOARDS } = await import('../lib/tools.js');
    const c = BOARDS.map((b) => b.creator).find((n) => n.toLowerCase().startsWith(t.toLowerCase().replace(/[^a-z]/g, '').slice(0, 4)) && t.length >= 3);
    if (c) {
      pn.creator = c; pn.whose = false;
      await sendNotesButtons(st, pn, `OK, *${pn.brand} × ${c}*.`);
      return;
    }
    if (/^(cancel|no|stop|leave it)\.?$/i.test(t)) { pn.resolved = 'cancelled'; await say(st, 'OK, I didn\'t send it.'); return; }
  }
  // Waiting for the change to a draft: our last message asked for it (after tapping Edit), within the hour
  const lastOurs = [...st.messages].reverse().find((x) => x.role === 'assistant' && x.meta !== 'pending-doc');
  if (lastOurs?.meta === 'edit-ask' && lastOurs.draft && Date.now() - Date.parse(lastOurs.at) < 36e5) {
    if (/^(cancel|stop|never ?mind|leave it)\.?$/i.test(t)) { await say(st, 'OK, the draft is unchanged.'); return; }
    await applyEdit(st, lastOurs.draft, t);
    return;
  }
  if (/^(show me|pending|what'?s pending|digest|inbox|approvals?)\??$/i.test(t)) { await sendDigest(st); return; }
  if (/^(yes|y|confirm|go ahead|do it)\.?!?$/i.test(t) && st.messages.some((x) => x.role === 'assistant' && x.pending?.length && !x.resolved)) { await resolvePending(st, true); return; }
  if (/^(no|cancel|stop|don'?t)\.?!?$/i.test(t) && st.messages.some((x) => x.role === 'assistant' && x.pending?.length && !x.resolved)) { await resolvePending(st, false); return; }

  // A change to the draft we were just talking about ("change 'confirm shortly' to 'that works'"): apply it to that
  // draft and show the new version with its buttons, instead of sending them off to Approvals
  const focus = await focusDraft(st, quotedText);
  // Only right after we were talking about a draft, and never for "send it" / "drop it" (those are the buttons' job)
  const lastA = [...st.messages].reverse().find((x) => x.role === 'assistant' && !['pending-doc', 'nudge', 'morning'].includes(x.meta));
  const aboutDraft = lastA && (lastA.draft || /\bdraft|approvals\b/i.test(lastA.content || ''));
  const verbOnly = /^(send|reject|drop|delete|cancel)( it| this| that)?\.?!?$/i.test(t);
  if (focus && aboutDraft && !verbOnly && t.length < 400 && !/https?:\/\//i.test(t) && EDIT_WORDS.test(t) && !/\?\s*$/.test(t) && !(await namesOtherBrand(t, focus))) { await applyEdit(st, focus, t); return; }

  // "Send this contract to Atoms × Lindsay" / "mail Atoms": a draft for that brand is already waiting, so show it
  // (with the file they just sent attached) instead of paying the AI to write the same email again
  if (/\b(send|mail|e-?mail|share|draft|forward|reply)\b/i.test(t) && !/\b(new|another|fresh|rewrite)\b/i.test(t)) {
    const { listDrafts } = await import('../lib/outbox.js');
    const hay = brandKey(`${t}\n${quotedText}`);
    const waiting = (await listDrafts()).filter((d) => d.status === 'Draft' && brandKey(d.brand).length >= 3 && hay.includes(brandKey(d.brand)));
    if (waiting.length) {
      const file = [...st.messages].reverse().find((x) => x.role === 'user' && x.file && Date.now() - Date.parse(x.at) < 6 * 36e5)?.file;
      if (file && waiting.length === 1 && /\b(this|it|contract|file|pdf|doc|attach)/i.test(t)) await attachFileToDraft(waiting[0].id, file);
      if (await showDrafts(st, `${t}\n${quotedText}`)) return;
    }
  }

  // "What's the email you drafted?": show the draft itself with its buttons, for the brand they named, the alert they
  // replied to, or the brand we were just talking about
  if (/\b(draft(ed)?|e-?mail|mail|reply|wrote|written)\b/i.test(t) && !/\b(draft|write|send|make|create)\s+(a|an|me|new)\b/i.test(t)) {
    if (await showDrafts(st, `${t}\n${quotedText}`)) return;
    // Falling back to the draft we were just on only for a plain "show me the mail" question, never for a long
    // message that merely contains the word "email" (a forwarded brief, an instruction)
    const askShow = t.length < 90 && asksForOurDraft(t);
    if (focus && askShow && await showDraftById(st, focus)) return;
  }

  // A question or instruction: the same brain as the dashboard chat, with this chat's recent history
  const history = st.messages
    // Internal bookkeeping lines ("(reels now go to Lindsay)", reel claims) are not things anyone said: the chat brain
    // started copying "(reels now go to Lindsay)" onto its answers (Harsh, Dec 22)
    .filter((x) => !['morning', 'nudge', 'pending-doc', 'reel-creator', 'reel-claim'].includes(x.meta) && x.content && !/^\((reels now go to|reel claim|reels already handled)/.test(x.content))
    .slice(-14)
    .map((x) => ({ role: x.role, content: x.content }));
  const { ask } = await import('../lib/ask.js');
  // The last file they sent (within 6 hours) can go out with an email: "send this contract to Atoms × Lindsay"
  const fileMsg = [...st.messages].reverse().find((x) => x.role === 'user' && x.file && Date.now() - Date.parse(x.at) < 6 * 36e5) || null;
  const sentFile = fileMsg?.file || null;
  const r = await ask({ channel: 'whatsapp', save: false, chatId: st.chatId, messages: history, person: st.person.name, file: sentFile, fileAt: fileMsg?.at || null,
    reels: { context: reelContext(st.messages), links: st.messages.filter((x) => x.role === 'user').flatMap((x) => reelLinks(x.content)) }, quoted: quotedText });
  const reply = r.data.reply || `⚠️ ${r.data.error || 'Something went wrong, try again.'}`;
  const pending = r.data.pending || [];
  if (pending.length) {
    await sendText(st.person.number, reply);
    await sendButtons(st.person.number, `Make this change?\n${pending.map((p) => '• ' + p.summary).join('\n')}`, [{ id: 'yes', title: '✅ Yes, do it' }, { id: 'no', title: '✖️ Cancel' }]);
  } else {
    await sendText(st.person.number, reply);
  }
  st.messages.push({ role: 'assistant', content: reply, meta: r.data.meta || 'wa', at: new Date().toISOString(), ...(pending.length ? { pending } : {}) });
  for (const f of r.data.filed_reels || []) st.messages.push({ role: 'assistant', content: `(reels already handled: ${f.links.length})`, meta: 'reel-done', links: f.links, creator: f.creator, ...(f.moved_from ? { moved_from: f.moved_from } : {}), at: new Date().toISOString() });
  // Learns on its own from what was said, like Claude's memory (Harsh, Dec 23); skipped when it already saved a memory
  if (!(r.data.tools_used || []).some((x) => /remember|forget|save_lesson/.test(x))) {
    try {
      const earlier = st.messages.slice(-8, -2).filter((x) => x.role === 'user' || x.role === 'assistant').map((x) => `${x.role === 'user' ? 'Person' : 'PM'}: ${String(x.content || '').slice(0, 400)}`).join('\n');
      await (await import('../lib/autolearn.js')).learnFrom({ said: text, reply, earlier });
    } catch (e) { console.error('auto-learn', e.message); }
  }
}

// Change a draft from WhatsApp: a short instruction is applied by the PM, a full pasted email replaces the body.
// The new version is saved in Approvals and shown again with Send / Edit / Reject, nothing goes out until Send.
// "Why did you reject it?" answered: the reason becomes a lesson the PM reads before the next similar email
async function learnFromReject(st, msg, why) {
  const { readDraftById } = await import('../lib/outbox.js');
  const d = await readDraftById(msg.rejected).catch(() => null);
  const L = await import('../lib/lessons.js');
  const r = await L.learn({ correction: `Harsh rejected this ${d?.kind || ''} email${d?.brand ? ` to ${d.brand}` : ''} because: ${why}\n\nThe rejected email:\n${String(d?.body || '').replace(/<br\s*\/?>/g, '\n').slice(0, 1500)}`, source: 'Draft rejected', example: `${d?.brand || ''} ${d?.kind || ''}: ${d?.subject || ''}`.trim() });
  try { await (await import('../lib/testbank.js')).caseFromDraft(d || {}, r, { source: 'Draft rejected', reason: why }); } catch { /* the test bank is best-effort */ }
  msg.resolved = 'learned';
  await say(st, r?.added ? `📝 Got it, I'll remember: *${r.added}*` : r?.repeated ? `📝 Noted. That's a lesson I already had (*${r.repeated}*), now seen ${r.times} times, so I'm treating it as a priority.` : '📝 Noted.');
}

async function applyEdit(st, id, instruction) {
  const { readDraftById, saveDraft } = await import('../lib/outbox.js');
  const d = await readDraftById(id);
  if (d.status !== 'Draft') { await say(st, `That email is already ${String(d.status || 'gone').toLowerCase()}, so I left it.`); return; }
  const { claude, HAIKU } = await import('../lib/claude.js');
  const sys = [
    'You edit an email draft for a creator-management agency. You get the current draft and a message from a teammate.',
    'If the message is a complete email meant to replace the draft, return it cleaned up. Otherwise apply exactly what they asked, change nothing else, and keep the same greeting and sign-off.',
    'Never invent prices, dates, usage terms or commitments the teammate did not give. Keep the tone natural and plain, the way a person writes.',
    'Avoid stacking three parallel items for rhythm, avoid "it\'s not X, it\'s Y" phrasing, and avoid strings of short choppy fragments.',
    'Return only the email body, with no subject line and no commentary.',
  ].join(' ');
  const r = await claude({
    _job: 'whatsapp',
    model: HAIKU, max_tokens: 1500, system: sys,
    messages: [{ role: 'user', content: `CURRENT DRAFT:\n${d.body}\n\nTEAMMATE'S MESSAGE:\n${instruction}` }],
  });
  const body = (r.content || []).map((c) => c.text || '').join('').trim();
  if (!body) { await say(st, "⚠️ I couldn't rewrite that one. Try saying the change another way, or edit it in Approvals."); return; }
  await saveDraft(id, { body });
  // Harsh had to change it: what he asked for is a lesson for the next draft like this one
  try { const L = await import('../lib/lessons.js'); if (L.changedEnough(d.body, body)) await (await import('../lib/testbank.js')).caseFromDraft(d, await L.learn({ correction: `Harsh changed a ${d.kind || ''} email${d.brand ? ` to ${d.brand}` : ''} before sending. His instruction: "${instruction}".\nBefore:\n${String(d.body || '').replace(/<br\s*\/?>/g, '\n').slice(0, 1200)}\nAfter:\n${String(body).replace(/<br\s*\/?>/g, '\n').slice(0, 1200)}`, source: 'Draft edit', example: `${d.brand || ''} ${d.kind || ''}`.trim() }), { source: 'Draft edit', reason: instruction, after: body }); } catch { /* learning is best-effort */ }
  try {
    const { log } = await import('../lib/briefs.js');
    await log({ event: `Draft edited on WhatsApp: ${d.subject || id}`, outcome: 'Rule', email: { messageId: '' }, details: `By ${st.person.name}: ${instruction}`.slice(0, 1800), area: 'System', source: 'WhatsApp' });
  } catch { /* the log is best-effort */ }
  const card = draftCard({ ...d, body });
  await sendText(st.person.number, `Updated ✏️\n\n${body}`);
  const sent = await sendButtons(st.person.number, `Send this version to ${d.to || '(no address yet)'}?`, draftButtons(id));
  st.messages.push({ role: 'assistant', content: card.slice(0, 1500), meta: 'draft', draft: id, wid: sentId(sent), at: new Date().toISOString() });
}

const EDIT_WORDS = /\b(change|replace|edit|rewrite|reword|remove|delete|drop|add|instead|make it|update|swap|say|mention|shorten|tweak|fix)\b/i;
// Brand names compare without "AI", "app", ".io" and the like: "higgsfield" finds the "Higgsfield.AI" draft
const brandKey = (x) => String(x || '').toLowerCase().replace(/\.(ai|io|app|co|com)\b/g, ' ').replace(/\b(ai|inc|llc|ltd|app|the|team|io|hq|labs?|studio)\b/g, ' ').replace(/[^a-z0-9]/g, '');

// The draft this chat is about right now: one we just showed (within 2 hours), else the one whose brand came up in
// the last few messages. Only when exactly one draft fits, so a change never lands on the wrong email.
// "Runway x Chris: here are the ad codes" while another brand's draft is on screen is news for Runway, never an edit to
// that other draft. True when the message names a deal brand and the focused draft belongs to a different one.
export async function namesOtherBrand(text, draftId, { deals, drafts } = {}) {
  const hay = brandKey(text);
  if (!deals) { const { openDeals } = await import('../lib/briefs.js'); deals = await openDeals({ withClosed: true }).catch(() => []); }
  const named = [...new Set(deals.map((d) => d.brand).filter((b) => brandKey(b).length >= 3 && hay.includes(brandKey(b))))];
  if (!named.length) return false;
  if (!drafts) { const { listDrafts } = await import('../lib/outbox.js'); drafts = await listDrafts().catch(() => []); }
  const d = drafts.find((x) => x.id === draftId);
  if (!d?.brand) return true;
  return !named.some((b) => brandKey(b) === brandKey(d.brand));
}

// "Show me the mail" / "what's the reply you drafted?" asks for OUR draft. A question that merely mentions an email
// ("There must be a message where we share the email for them to give us access to the tool") is a question for the
// brain: system check Dec 2 night, Pratham asked it twice at 12:46 and 12:47 UTC and got the HoneyBook draft card back
// both times instead of an answer. Pure.
export function asksForOurDraft(text) {
  const t = String(text || '');
  if (/\b(e-?mail|mail)\s+(account|address|id|login)\b/i.test(t)) return false;
  return /\b(draft(ed)?|wrote|written)\b/i.test(t)
    || /\b(show|see|read|open)\b[^.?!\n]{0,20}\b(e-?mail|mail|reply)\b/i.test(t)
    || /\b(what|which|where)('?s| is| was)?\b[^.?!\n]{0,15}\b(e-?mail|mail|reply)\b[^.?!\n]{0,25}\b(you|we)\b[^.?!\n]{0,15}\b(made|sending|send|sent|wrote|drafted|prepared)\b/i.test(t);
}

async function focusDraft(st, quotedText = '') {
  const recent = st.messages.slice(-8).filter((x) => x.at && Date.now() - Date.parse(x.at) < 2 * 36e5);
  const shown = [...recent].reverse().find((x) => x.role === 'assistant' && x.draft);
  const { listDrafts } = await import('../lib/outbox.js');
  const drafts = (await listDrafts().catch(() => [])).filter((d) => d.status === 'Draft');
  if (shown && drafts.some((d) => d.id === shown.draft)) return shown.draft;
  const hay = brandKey(`${quotedText}\n${recent.map((x) => x.content || '').join('\n')}`);
  const hits = drafts.filter((d) => { const b = brandKey(d.brand); return b.length >= 3 && hay.includes(b); });
  return hits.length === 1 ? hits[0].id : null;
}

async function showDraftById(st, id) {
  const { readDraftById } = await import('../lib/outbox.js');
  const d = await readDraftById(id).catch(() => null);
  if (!d || d.status !== 'Draft') return false;
  if (!d.brand && d.dealId) { try { const { notion, plain } = await import('../lib/notion.js'); const p = await notion('GET', `/pages/${d.dealId}`); d.brand = plain(p.properties?.['Brand Name']); } catch { /* card says Brand */ } }
  await sendText(st.person.number, `*${d.subject}*\nTo: ${d.to || '⚠️ no address yet'}${d.cc ? '\nCc: ' + d.cc : ''}\n\n${d.body}`);
  const sent = await sendButtons(st.person.number, 'Send it, change it, or drop it? To change it, just tell me what to change.', draftButtons(id));
  st.messages.push({ role: 'assistant', content: draftCard(d).slice(0, 1500), meta: 'draft', draft: id, wid: sentId(sent), at: new Date().toISOString() });
  return true;
}

// Drafts waiting in Approvals whose brand is named in the message (or in the alert they replied to): each one in full,
// then Send / Edit / Reject. Returns false when nothing matches, so the question goes to the PM brain instead.
// Put a file sent in this chat on a waiting draft (no AI): it goes out as the email's attachment
// The contract still waiting for "which brand?" (asked in the last 6 hours, not sent since)
function pendingContract(st) {
  for (let i = st.messages.length - 1; i >= 0; i--) {
    const x = st.messages[i];
    if (x.meta === 'contract-done') return null;
    if (x.meta === 'contract-ask') return Date.now() - Date.parse(x.at) < 6 * 36e5 ? x.file : null;
  }
  return null;
}
// The creator the latest "which deal?" ask for this file was scoped to, or ''
function contractAskCreator(st, file) {
  for (let i = st.messages.length - 1; i >= 0; i--) {
    const x = st.messages[i];
    if (x.meta === 'contract-done') return '';
    if (x.meta === 'contract-ask' && (!file || !x.file || x.file.mediaId === file.mediaId)) return x.creator || '';
  }
  return '';
}
// A signed contract dropped into the chat goes to the brand by itself (lib/contracts.js). Returns true when handled.
async function signedContract(st, file, hint = '', answering = false) {
  const C = await import('../lib/contracts.js');
  // The contract text is read every time, also when Harsh answers "which brand?", so the creator check always runs
  let text = '';
  if (/pdf/i.test(`${file.mime} ${file.filename}`)) {
    try { const W = await import('../lib/whatsapp.js'); const got = await W.downloadMedia(file.mediaId); const { pdfText } = await import('../lib/pdftext.js'); text = (await pdfText(got.data, 20000)) || ''; } catch { /* name and caption still work */ }
  }
  if (!answering && !C.looksLikeContract(file.filename, text, hint)) return false;
  const { openDeals } = await import('../lib/briefs.js');
  const deals = await openDeals({ withClosed: true }).catch(() => []);
  // Which deal: on an answer, only Harsh's words pick it; otherwise caption, file name and contract text
  // After "Which of Lindsay's deals is it for?", the brand answer only picks among Lindsay's deals (Harsh, Dec 7: "Luma AI"
  // also matched Chris's Luma AI deals, nothing was picked and the chat brain claimed a draft that never existed)
  const scope = answering ? contractAskCreator(st, file) : '';
  const pool = scope ? deals.filter((d) => String(d.creator || '').toLowerCase().split(/\s+/)[0] === scope.toLowerCase().split(/\s+/)[0]) : deals;
  const T0 = await import('../lib/contracttrack.js');
  const openRows0 = await T0.openContracts().catch(() => []);
  let deal = C.matchDeal({ caption: hint, filename: answering ? '' : file.filename, text: answering ? '' : text }, pool, { openRows: openRows0 });
  // "it's duncan": only the creator named. The contract text picks which of that creator's deals; if it can't, ask
  // again with that creator's deals, and never let the answer fall through to a drafted reply (Nov 22: "it's duncan"
  // became a Luma AI × Duncan email with the Fotor contract attached)
  if (!deal && answering) {
    const pick = C.dealFromCreatorAnswer(hint, { filename: file.filename, text }, deals, { openRows: openRows0 });
    if (pick.deal) deal = pick.deal;
    else if (pick.creator) {
      const list = pick.options.map((d) => d.brand).filter(Boolean).slice(0, 8);
      const ask = `📎 Which of ${pick.creator}'s deals is *${file.filename}* for?${list.length ? ` Open ones: ${list.join(', ')}.` : ''} Reply with the brand name (e.g. "${list[0] || 'Atoms'}").`;
      const sentAsk = await sendText(st.person.number, ask);
      st.messages.push({ role: 'assistant', content: ask, meta: 'contract-ask', file, creator: pick.creator, wid: sentId(sentAsk), at: new Date().toISOString() });
      return true;
    }
  }
  if (!deal && answering) return false; // not a brand name: let the message be handled normally
  // Safety checks before anything goes to a brand on its own (lib/contracts.js contractChecks). Nov 16: the Atoms
  // agreement (Lindsay's) went to Holo AI x Chris's agency, who had never sent us a contract.
  let why = [];
  if (deal) {
    const T = await import('../lib/contracttrack.js');
    const openRows = await T.openContracts().catch(() => []);
    why = C.contractChecks(deal, { caption: hint, filename: file.filename, text, answered: answering, openRows });
  }
  if (!deal || why.length) {
    const hard = deal && C.hardStop(why);
    const ask = !deal
      ? `📎 Got *${file.filename}*. Which brand is this signed contract for? Reply with the brand name (e.g. "Atoms") and I'll check it and email it to them.`
      : hard
        ? `🛑 I haven't sent *${file.filename}*: ${why.filter((w) => C.hardStop([w])).join('; ')}. If it really goes to ${deal.brand}, send it from Gmail.`
        : `📎 Got *${file.filename}*. It looks like the *${deal.brand} × ${deal.creator}* contract (to ${deal.brandEmail}), but I haven't sent it: ${why.join('; ')}. Reply with the brand name (e.g. "${deal.brand}") and I'll send it.`;
    const sentAsk = await sendText(st.person.number, ask);
    // The message id is kept so a swipe-reply to this question finds it (and its file)
    st.messages.push({ role: 'assistant', content: ask, meta: hard ? 'contract-done' : 'contract-ask', file: hard ? undefined : file, wid: sentId(sentAsk), at: new Date().toISOString() });
    return true;
  }
  try {
    const r = await C.sendSignedContract(deal, file);
    st.messages.push({ role: 'assistant', content: '', meta: 'contract-done', at: new Date().toISOString() });
    await say(st, r.already ? `✅ *${file.filename}* already went to ${r.to} for *${r.brand} × ${r.creator}*${r.already ? ` (${r.already})` : ''}, so I didn't send it again. If they need it once more, send it from Gmail.` : `✅ Sent the signed contract (*${file.filename}*) to ${r.to} for *${r.brand} × ${r.creator}*, in the brand's email thread.`);
  } catch (e) {
    await say(st, `⚠️ Couldn't send the signed contract for *${deal.brand} × ${deal.creator}*: ${String(e.message).slice(0, 200)}`);
  }
  return true;
}

async function attachFileToDraft(id, file) {
  const W = await import('../lib/whatsapp.js');
  const { uploadToNotion } = await import('../lib/briefs.js');
  const { notion } = await import('../lib/notion.js');
  const got = await W.downloadMedia(file.mediaId);
  const up = await uploadToNotion({ filename: file.filename, mimeType: file.mime || got.mimeType, data: got.data });
  if (!up) throw new Error('Could not save the file, send it again');
  await notion('PATCH', `/pages/${id}`, { properties: { 'Send File': { files: [{ type: 'file_upload', file_upload: { id: up }, name: String(file.filename).slice(0, 100) }] }, Attach: { select: { name: 'File' } } } });
}

// The PM asked for something a brand wants (ad codes, analytics). A swipe-reply to that question, or the next message
// within 2 hours when the question is the last thing we said, is the answer: it becomes the email draft (one AI call).
// A message that names a different creator is never the answer to this creator's question, even when the brand
// matches: "Chris X Elevenlabs brand deal, add a new card" became a made-up "we've checked, the post is live" reply to
// the ElevenLabs × Duncan Instagram question (system check, Nov 9)
const CREATOR_WORDS = { brad: 'Brad', chris: 'Chris', lindsay: 'Lindsay', emtech: 'Emtech', duncan: 'Duncan', valeri: 'Valeri', valerie: 'Valeri', david: 'David Iya', nicole: 'Nicole', dmytro: 'Dmytro', dymtro: 'Dmytro', jonathan: 'Jonathan' };
export function namesOtherCreator(text, creator) {
  const named = [...new Set((String(text).toLowerCase().match(/[a-z]+/g) || []).map((w) => CREATOR_WORDS[w]).filter(Boolean))];
  if (!named.length || !creator) return false;
  const own = CREATOR_WORDS[String(creator).split(/\s+/)[0].toLowerCase()] || creator;
  return !named.includes(own);
}
// A "Creator x Brand" label naming another brand is never the answer to this brand's question either: Harsh's
// "<higgsfield link> / Lindsay X Higgsfield" (not a swipe-reply) was taken as the answer to the Tripo 3D × Lindsay
// account-email ask 96 minutes earlier and the Higgsfield link went to Rajeshwari at JEEVMEDIA (system check, Nov 18)
export function labelNamesOtherBrand(text, brand) {
  const want = brandKey(brand);
  if (want.length < 3) return false;
  const t = String(text || '');
  const pairs = [...t.matchAll(/([A-Za-z][\w.&'-]*(?:\s+[A-Za-z][\w.&'-]*){0,2})\s+(?:x|×)\s+([A-Za-z][\w.&'-]*(?:\s+[A-Za-z][\w.&'-]*){0,2})/gi)];
  for (const m of pairs) {
    for (const [a, b] of [[m[1], m[2]], [m[2], m[1]]]) {
      const words = a.toLowerCase().match(/[a-z]+/g) || [];
      if (!words.some((w) => CREATOR_WORDS[w])) continue;
      const k = brandKey(b.replace(/\b(brand|deal|video|videos|reel|reels|campaign|brief)\b.*$/i, ''));
      if (k.length >= 3 && !k.includes(want) && !want.includes(k)) return true;
    }
  }
  return false;
}
const teamNotes = (text = '') => /^\s*[\w .&'-]{2,40}\s+(x|×)\s+[\w .&'-]{2,40}\s+(changes|fixes|edits|feedback|notes|revisions?)\s*$/im.test(String(text)) || looksLikeCutNotesSync(text);
// Harsh's "Hi" (sent to open the WhatsApp window) is a greeting, never the answer to the question above it (CapCut x
// Lindsay, Nov 20: "Hi" 2 minutes after the GTA 6 brief ask became "we are open to switching ... and can make that work
// for this weekend" to Sophie, a decision nobody gave; night system check, rule 13)
export function isGreeting(text) {
  return /^\s*(hi+|hey+|hello+|helo|hiya|yo|gm|good (morning|afternoon|evening|night))[\s.!,]*(harsh|pm|there|team)?[\s.!👋]*$/i.test(String(text || ''));
}
// An ad code ask is only answered by a swipe-reply or by a message that really holds a code or a post link: anything else
// Harsh types after it is ordinary chat and must reach the chat brain (lib/adcodes.js)
export function infoAskFor(st, replyTo, text = '') {
  const hit = infoAskIn(st, replyTo, text);
  return hit?.infoAsk?.codes && hit !== replyTo && !codeTokens(text).length && !Object.keys(postLinks(text)).length ? null : hit;
}
function infoAskIn(st, replyTo, text = '') {
  if (!replyTo && isGreeting(text)) return null;
  if (replyTo?.meta === 'info-ask' && replyTo.infoAsk && !replyTo.resolved) return replyTo;
  const forOther = (x) => namesOtherCreator(text, x?.infoAsk?.creator) || labelNamesOtherBrand(text, x?.infoAsk?.brand);
  const open = [...st.messages].reverse().filter((x) => x.role === 'assistant' && x.meta === 'info-ask' && x.infoAsk && !x.resolved && Date.now() - Date.parse(x.at) < 3 * 864e5);
  // A swipe on the alert that followed the question, or a message that names the brand ("this is emergent ad code …")
  if (replyTo && open.length) { const q = open.find((x) => replyTo.content && brandKey(replyTo.content).includes(brandKey(x.infoAsk.brand || ''))); if (q && brandKey(q.infoAsk.brand || '').length >= 3 && !forOther(q)) return q; }
  // ...but a question about it ("any update on Emergent?") is not the answer
  // Change notes for our own team ("Brad x promo cut changes", cut notes) are not what the brand asked for
  if (teamNotes(text)) return null;
  const asking = /\?\s*$/.test(String(text).trim()) || /^(any|what|when|where|did|has|have|is|are|can|could|how|why|status|update|whats|what's)\b/i.test(String(text).trim());
  const named = asking ? [] : open.filter((x) => { const b = brandKey(x.infoAsk.brand || ''); return b.length >= 3 && brandKey(text).includes(b) && !forOther(x); });
  if (named.length === 1) return named[0];
  // A question Harsh asks the PM is never the answer to the ask above it unless he swipe-replies onto that ask
  // (Squarespace x Duncan, Dec 14: "Do you know everything about what's going on in the agency ?" became "Duncan just
  // logged in and was able to access Forma successfully" to Gabbie, a fact nobody gave; morning system check Dec 15, rule 13)
  if (asking && !replyTo) return null;
  const last = [...st.messages].reverse().find((x) => x.role === 'assistant' && !['pending-doc', 'nudge', 'alert'].includes(x.meta));
  return last?.meta === 'info-ask' && last.infoAsk && !last.resolved && !forOther(last) && Date.now() - Date.parse(last.at) < 2 * 36e5 ? last : null;
}
// A bare "Okay" / "ok" / "noted" holds nothing the brand asked for (Vmake AI x Lindsay, Nov 19: Harsh's "Okay" 12 minutes
// after the contract ask became "we'll send over the signed contract along with our payment details separately")
export function isBareAck(text) {
  return isGreeting(text) || /^\s*(ok(ay)?|k|kk|okk+|sure|fine|noted|got it|cool|alright|thanks|thank you|ty|yes ok|👍|👌|✅)[\s.!]*$/i.test(String(text || ''));
}
// Ad codes: saved on the deal and sent by the collector, word for word (lib/adcodes.js)
async function answerCodes(st, msg, deal, text) {
  const a = msg.infoAsk;
  const A = await import('../lib/adcodes.js');
  const got = { codes: A.parseCodes(text, a.codes), links: A.postLinks(text) };
  if (Object.keys(got.codes).length || Object.keys(got.links).length) {
    const { miss, sent } = await A.received(deal, got);
    if (miss.codes.length || miss.links.length) { await say(st, `Saved. ${deal.brand} still needs ${A.needWords(miss)}.`); return; }
    msg.resolved = 'answered';
    await say(st, sent === 'in the invoice email' ? `Saved. The codes go to ${deal.brand} in the invoice email.` : sent ? `Saved. The email to ${deal.brand} goes out in about 30 minutes.` : `Saved. I'll send it to ${deal.brand} on my next run.`);
    return;
  }
  await say(st, `I couldn't find a code in that, so nothing was saved. Paste ${A.needWords({ codes: a.codes, links: [] })} for ${deal.brand}.`);
  return;
}
async function answerInfoAsk(st, msg, text, file) {
  const a = msg.infoAsk;
  if (!file && isBareAck(text)) { await say(st, `I haven't written anything to ${a.brand || 'them'}: that didn't hold the ${a.need}. Swipe-reply to the question with it (text, codes, links or a file) and I'll draft the email.`); return; }
  if (/^(cancel|skip|ignore|no|not now|leave it)\.?$/i.test(String(text || '').trim())) { msg.resolved = 'skipped'; await say(st, 'OK, I won\'t reply to them about it.'); return; }
  const { openDeals } = await import('../lib/briefs.js');
  const deal = (await openDeals({ withClosed: true })).find((d) => d.id === a.dealId);
  if (!deal) { await say(st, 'I couldn\'t find that deal anymore.'); return; }
  if (a.codes && !file) { await answerCodes(st, msg, deal, text); return; }
  const here = { ...deal, threadId: a.threadId || deal.threadId, messageRfc: a.messageRfc || deal.messageRfc, threadSubject: a.subject || deal.threadSubject, brandEmail: a.brandEmail || deal.brandEmail };
  const { writeEmail, createDraft } = await import('../lib/outbox.js');
  const mail = await writeEmail({ kind: 'Reply', deal: here, facts: { their_latest_message: a.theirMessage, they_asked_for: a.need, we_provide: text || '(see the attached file)', note: 'Give them exactly what we_provide says, word for word for any codes, links or numbers. Keep it short.' } });
  let sendFile = null;
  if (file?.mediaId) {
    const W = await import('../lib/whatsapp.js');
    const { uploadToNotion } = await import('../lib/briefs.js');
    const got = await W.downloadMedia(file.mediaId);
    const id = await uploadToNotion({ filename: file.filename, mimeType: file.mime || got.mimeType, data: got.data });
    if (id) sendFile = [{ type: 'file_upload', file_upload: { id }, name: String(file.filename).slice(0, 100) }];
  }
  // The answer didn't hold what the brand asked for, so the email could only promise it later: no draft, ask again
  // (CapCut x Chris, Nov 9: "will send over both UIDs right away" written from a message about another deal)
  const { checkDraft } = await import('../lib/outbox.js');
  if (!file && checkDraft({ body: mail.body }).issues.some((i) => /promises to send something later/.test(i))) {
    await say(st, `That didn't look like the ${a.need} for ${deal.brand}, so I haven't written anything. Swipe-reply to the question with it and I'll draft the email.`);
    return;
  }
  msg.resolved = 'answered';
  // First brain -> second brain: Harsh's answer is a decision the brain keeps for this brand (lib/brain.js exports it)
  if (text) { const { logDecision } = await import('../lib/brain.js'); logDecision({ brand: deal.brand, creator: deal.creator, asked: a.need, answer: text }).catch(() => {}); }
  const r = await createDraft({ kind: 'Reply', deal: here, subject: mail.subject, body: mail.body, attach: sendFile ? 'File' : 'None', sendFile, video: deal.linkedVideo, why: `${deal.brand} asked for: ${a.need}. Written from your WhatsApp answer.`, notify: true });
  if (r.skipped) await say(st, 'A reply for that thread is already waiting, so I showed that one instead.');
}

async function showDrafts(st, text) {
  const { listDrafts } = await import('../lib/outbox.js');
  const key = brandKey;
  const hay = key(text);
  const drafts = (await listDrafts()).filter((d) => d.status === 'Draft');
  const hits = drafts.filter((d) => { const b = key(d.brand); return b.length >= 3 && hay.includes(b); });
  if (!hits.length) return false;
  for (const d of hits.slice(0, 3)) {
    await sendText(st.person.number, `*${d.subject}*\nTo: ${d.to || '⚠️ no address yet'}${d.cc ? '\nCc: ' + d.cc : ''}${d.why ? `\n_${String(d.why).replace(/\s*\[[^\]]*\]/g, '').slice(0, 220)}_` : ''}\n\n${d.body}`);
    const sent = await sendButtons(st.person.number, `${d.brand || 'This'} draft · send it, change it, or drop it? To change it, just tell me what to change.`, draftButtons(d.id));
    st.messages.push({ role: 'assistant', content: draftCard(d).slice(0, 1500), meta: 'draft', draft: d.id, wid: sentId(sent), at: new Date().toISOString() });
    // The file this email will carry, so it can be opened and checked right here
    if (d.attach && d.attach !== 'None') { const W = await import('../lib/whatsapp.js'); await W.sendDraftAttachment(st.person.number, d.id).catch(() => {}); }
  }
  if (hits.length > 3) await say(st, `…and ${hits.length - 3} more for that brand in Approvals.`);
  return true;
}


// ---------- a new brand deal forwarded from a creator ----------
// Brad / Emtech / Chris send their own deal info ("Here's the Luma info, brief, due Oct 21") and Harsh forwards it here.
// The PM works out whose deal it is and which brand, shows that with buttons, and on ✅ files it exactly like a brief
// email: a deal row (Brief Received, Needs Check), a card on the creator's board with the brief, and the script writer pinged.
// A tap that arrives before the offer's own save finishes: look again in the saved chat a few times before giving up
async function findPending(st, finder) {
  for (let i = 0; i < 3; i++) {
    const p = finder(st);
    if (p) return p;
    await new Promise((r) => setTimeout(r, 2500));
    const { mergeMessages } = await import('../lib/whatsapp.js');
    st.messages = mergeMessages(st.messages, (await loadState(st.person, { fresh: true })).messages);
  }
  return finder(st);
}
const pendingDeal = (st) => [...st.messages].reverse().slice(0, 12).find((x) => x.meta === 'deal-confirm' && !x.resolved && Date.now() - Date.parse(x.at) < 6 * 36e5);

async function maybeNewDeal(st, text, forwarded) {
  const t = text.trim();
  // A short follow-up to a video list still waiting for a tap ("we have total 4 video deals") fills that list in
  const waiting = pendingMore(st);
  if (waiting && t.length < 200 && !/https?:\/\//.test(t) && Date.now() - Date.parse(waiting.at) < 30 * 6e4) return false;
  const dealish = /\b(brand deal|brief|sponsor|collab|campaign|deliverable|due date|draft due|go live|script|ugc)\b/i.test(t);
  // Any brief link counts: Google Docs/Drive, Notion, Frame.io, Dropbox, a shared Claude artifact, or a Gmail
  // redirect wrapping one of them (google.com/url?q=...)
  const linky = /https?:\/\/((docs|drive)\.google\.com|[\w-]+\.notion\.(so|site)|notion\.(so|site)|frame\.io|(www\.)?dropbox|claude\.ai\/(artifact|public)|(www\.)?google\.com\/url\?)/i.test(t);
  // Harsh saying it outright: "Chris x ElevenLabs brand deal ... add a new card in the dashboard" (Nov 9: this went
  // to the general chat, which showed an unrelated ElevenLabs × Duncan draft instead)
  const explicit = /\b(brand deal|new deal|ugc deal|sponsor(ed)? deal|add (a )?(new )?(card|deal)|new card|open (a )?deal)\b/i.test(t);
  const morish = moreVideosAsk(t);
  const notesish = t.length > 150 && /\bscript\b/i.test(t) && /\b(feedback|changes?|notes?|additions?|instead of|could you|mention|edits?|tweaks?)\b/i.test(t);
  if (!(forwarded && (dealish || linky)) && !(t.length > 150 && dealish && linky) && !explicit && !notesish && !morish) return false;
  const { claude, HAIKU } = await import('../lib/claude.js');
  const { BOARDS } = await import('../lib/tools.js');
  const { openDeals } = await import('../lib/briefs.js');
  const roster = BOARDS.map((b) => b.creator);
  const deals = await openDeals().catch(() => []);
  const tool = { name: 'classify', description: 'Say whether this message is a brand deal for a NOOCAP creator and whose it is.', input_schema: { type: 'object', properties: {
    kind: { type: 'string', enum: ['new_deal', 'more_videos', 'script_feedback', 'other'], description: 'new_deal = hands over a sponsored brand deal or its brief for a creator to make (brief link, due date, deliverables), including a short note like "Chris x ElevenLabs brand deal, UGC, no rate, add a new card" with no rate or details. more_videos = Harsh asks for one or more NEW videos (cards) for a brand a creator already works with, usually with a brief link and a post date for each (e.g. "add 4 more videos of Higgsfield: 1. Today\'s video ... Brief: <link> 2. Tomorrow\'s video ... Brief: <link>"). Each brief link in such a message is a separate new video, never notes on an old script. script_feedback = a brand\'s notes, changes or additions on a script we ALREADY wrote and sent them (e.g. "add a line about X", "instead of Y say Z", "everything else is good"); never pick it when the message hands over new briefs or asks for new videos or cards. other = ordinary questions or instructions to the PM.' },
    videos: { type: 'array', description: 'more_videos only: one entry per new video named in the message, in order.', items: { type: 'object', properties: { title: { type: 'string', description: 'Short video title as written, e.g. "Fable 5.2 x Higgsfield: Free Unlimited V2 Racing Game"' }, brief: { type: ['string', 'null'], description: 'Its brief link, copied exactly, or null' }, post_date: { type: ['string', 'null'], description: 'Its post date as YYYY-MM-DD ("today" and "tomorrow" count from the date given above), or null' } }, required: ['title', 'brief', 'post_date'] } },
    count: { type: ['integer', 'null'], description: 'more_videos only: how many new videos Harsh asked for in total (e.g. 4 in "add 4 more videos"), even if fewer are described.' },
    is_brand_deal: { type: 'boolean', description: 'True only when kind is new_deal.' },
    creator: { type: ['string', 'null'], enum: [...roster, null], description: 'Whose deal it is, from clues in the message: their own email address (bradgainesmarketing@gmail.com is Brad), their name, their handle, or a creator who already has a deal with this brand. Null if you cannot tell.' },
    brand: { type: 'string', description: 'The brand name' },
    due: { type: ['string', 'null'], description: 'Draft or post due date as written, if any' },
    gist: { type: 'string', description: 'One short line on what the deal is' },
  }, required: ['kind', 'is_brand_deal', 'creator', 'brand', 'gist'] } };
  const r = await claude({ _job: 'whatsapp', model: HAIKU, max_tokens: 400, tools: [tool], tool_choice: { type: 'tool', name: 'classify' }, messages: [{ role: 'user', content: `Today is ${new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10)} (IST).\nNOOCAP creators: ${roster.join(', ')}.\nOpen deals: ${deals.map((d) => `${d.brand} (${d.creator})`).join(', ').slice(0, 2500)}\n\nMessage Harsh ${forwarded ? 'forwarded' : 'sent'} to the PM:\n${t.slice(0, 6000)}` }] });
  const x = (r.content || []).find((c) => c.type === 'tool_use')?.input;
  // "Add 4 more videos of Higgsfield" with new brief links was read as script feedback (Nov 9) and sent to the script writer
  // as script changes. New briefs or an ask for more videos are new cards, whatever the model said.
  // A list of dated videos for a brand the creator already has a deal or card with is more videos, not a new deal to
  // fold into that old deal ("The brand requires three videos..." for Lindsay x Higgsfield, Nov 9)
  const hasBrand = () => { const k = String(x?.brand || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6); return !!k && deals.some((d) => (!x.creator || d.creator === x.creator) && d.brand.toLowerCase().replace(/[^a-z0-9]/g, '').includes(k)); };
  if (x && (x.kind === 'more_videos' || (morish && (x.kind === 'script_feedback' || x.kind === 'other' || (x.kind === 'new_deal' && hasBrand()))))) return offerMoreVideos(st, t, x, deals, roster);
  if (x?.kind === 'script_feedback') return offerScriptNotes(st, t, x, deals, roster);
  if (!x?.is_brand_deal || x.kind === 'other') return false;
  const already = x.creator && deals.find((d) => d.creator === x.creator && d.brand.toLowerCase().replace(/[^a-z0-9]/g, '').includes(String(x.brand || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6)));
  // A brief for a brand whose deal is already Posted, Invoiced or Paid is a new deal of its own (rule 42). The offer said
  // "I'd add this brief to it" for Chris's Posted Higgsfield deal (Nov 16), Harsh tapped "Not a deal" and had to forward
  // the brief three times; filing it then opened a new deal anyway.
  const finished = already && isFinishedStage(already.stage);
  const head = `🆕 *New brand deal: ${x.brand || 'brand?'} × ${x.creator || 'whose?'}*\n• ${x.gist}${x.due ? `\n• Due: ${x.due}` : ''}${already ? (finished ? `\n• ${x.creator}'s earlier "${already.brand}" deal is ${already.stage}, so this brief gets a deal of its own` : `\n• ${x.creator} already has a "${already.brand}" deal (${already.stage}), so I'd add this brief to it`) : ''}`;
  const unwrapped = t.replace(/https?:\/\/(?:www\.)?google\.com\/url\?q=([^&\s]+)[^\s]*/gi, (m, q) => { try { return decodeURIComponent(q); } catch { return m; } });
  const entry = { role: 'assistant', content: head, meta: 'deal-confirm', dealText: unwrapped.slice(0, 9000), brand: x.brand, creator: x.creator || null, dealId: (!finished && already?.id) || null, at: new Date().toISOString() };
  // Saved BEFORE the buttons go out, so a tap a few seconds later finds it (Higgsfield × Chris, Nov 16)
  if (!x.creator) entry.whose = true;
  st.messages.push(entry);
  await saveState(st);
  if (!x.creator) {
    entry.whose = true;
    await sendText(st.person.number, `${head}\n\nWhose deal is this? Reply with the creator's name (${roster.join(', ')}).`);
  } else {
    await sendButtons(st.person.number, `${head}\n\nFile it? I'll ${already ? 'add the brief to that deal and its card' : `open the deal, make the card on ${x.creator}'s board with the brief`} and tell the script writer.\n\n*WhatsApp* = ${x.creator} handles the brand, so I never email them. *Email* = we run it from our inbox.\nWrong creator? Just reply with the right name.`, [{ id: 'dealwa', title: '✅ File · WhatsApp' }, { id: 'dealmail', title: '📧 File · Email' }, { id: 'dealno', title: '✖️ Not a deal' }]);
  }
  return true;
}

// ---------- more videos for a brand the creator already works with ----------
// "I am telling you to add 4 more videos of Higgsfield: 1. Today's video ... Brief: <link> 2. ..." (Harsh, Nov 9).
// Each described video becomes its own card on the creator's board (Script Draft, sponsor, brief link, post date), and
// The script writer hears about them in one message. Videos asked for without a brief are listed as still to come.
export function moreVideosAsk(text) {
  // WhatsApp pastes hide word-joiners and zero-width spaces after list numbers ("1.\u2060 \u2060Today's Video")
  const t = String(text || '').replace(/[\u200b-\u200d\u2060\ufeff]/g, '');
  const n = '(\\d+|one|two|three|four|five|six|seven|eight)';
  // "The brand requires three videos on the following dates", "we have total 4 video deals"
  if (new RegExp(`\\b(requires?|needs?|wants?|asked for|asking for|booked|confirmed)\\s+(the\\s+)?${n}\\s+(more\\s+|new\\s+)?(videos?|reels?)\\b`, 'i').test(t)) return true;
  if (new RegExp(`\\b${n}\\s+(videos?|reels?)\\s+(deals?|campaigns?)\\b`, 'i').test(t)) return true;
  // A numbered list of two or more videos, with at least one brief link
  const items = t.match(/(^|\n)\s*\d+[.)]\s*[^\n]*\b(video|reel)\b/gi) || [];
  if (items.length >= 2 && /https?:\/\//.test(t)) return true;
  const num = '(\\d+|one|two|three|four|five|six|a few|some)';
  if (new RegExp(`\\b(add|make|create|open|need)\\b[^.\\n]{0,40}\\b${num}?\\s*(more|new|extra|other)\\s+(videos?|cards?|reels?|briefs?)\\b`, 'i').test(t)) return true;
  if (/\b(here'?s|here is|these are|sending)\b[^.\n]{0,30}\b(the\s+)?(briefs?|breifs?)\b/i.test(t) && (t.match(/https?:\/\//g) || []).length >= 1) return true;
  return false;
}
const pendingMore = (st) => [...st.messages].reverse().slice(0, 12).find((x) => x.meta === 'more-confirm' && !x.resolved && Date.now() - Date.parse(x.at) < 6 * 36e5);
async function offerMoreVideos(st, t, x, deals, roster) {
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const key = norm(x.brand).slice(0, 6);
  const same = key ? deals.filter((d) => norm(d.brand).includes(key) && (!x.creator || d.creator === x.creator)) : [];
  const deal = same[0];
  // Guess the creator from the deal only when exactly one creator works with this brand right now
  const creator = x.creator || (new Set(same.map((d) => d.creator)).size === 1 ? deal.creator : null);
  const links = t.match(/https?:\/\/[^\s)>\]]+/g) || [];
  let videos = (x.videos || []).filter((v) => v && v.title);
  // The model missed the list: one card per brief link at least
  if (!videos.length && links.length) videos = links.map((l, i) => ({ title: `${x.brand || 'Brand'} video ${i + 1}`, brief: l, post_date: null }));
  const total = Math.max(Number(x.count) || 0, videos.length);
  const missing = Math.max(0, total - videos.length);
  const entry = { role: 'assistant', meta: 'more-confirm', brand: deal?.brand || x.brand, creator, videos, missing, at: new Date().toISOString() };
  st.messages.push(entry);
  await showMore(st, entry, roster);
  await saveState(st);
  return true;
}
async function showMore(st, entry, roster) {
  if (!roster) { const { BOARDS } = await import('../lib/tools.js'); roster = BOARDS.map((b) => b.creator); }
  const { videos = [], missing = 0, creator } = entry;
  const day = (d) => (d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'no date');
  const list = videos.map((v, i) => `${i + 1}. ${v.title} · posts ${day(v.post_date)}${v.brief ? '' : ' · brief comes later'}`).join('\n');
  entry.content = `🎬 *${videos.length} new video${videos.length === 1 ? '' : 's'}: ${entry.brand || 'brand?'} × ${creator || 'whose?'}*\n${list}${missing ? `\n+ ${missing} more you mentioned, waiting for their brief${missing === 1 ? '' : 's'}` : ''}`;
  if (!creator) {
    await sendText(st.person.number, `${entry.content}\n\nWhose videos are these? Reply with the creator's name (${roster.join(', ')}).`);
  } else if (!videos.length) {
    await sendText(st.person.number, `${entry.content}\n\nSend me the brief link and post date for each one and I'll make the cards.`);
  } else {
    await sendButtons(st.person.number, `${entry.content}\n\nAdd them? I'll make ${videos.length === 1 ? 'a card' : 'one card each'} on ${creator}'s board (Script Draft, sponsor, brief linked, post date set) and send the script writer the briefs. A brief already on the board keeps its card.\nWrong creator? Just reply with the right name.`, [{ id: 'moreyes', title: `➕ Add ${videos.length} card${videos.length === 1 ? '' : 's'}` }, { id: 'moreno', title: '✖️ Don\'t add' }]);
  }
}
async function addMoreVideos(st) {
  const p = await findPending(st, pendingMore);
  if (!p) { await say(st, 'Those videos are no longer waiting. Send them again.'); return; }
  if (!p.creator) { await say(st, 'Whose videos are they? Reply with the creator\'s name.'); return; }
  p.resolved = 'adding'; await saveState(st);
  const { addVideoCards } = await import('../lib/briefs.js');
  try {
    const made = await addVideoCards({ creator: p.creator, brand: p.brand, videos: p.videos });
    p.resolved = 'added';
    const fresh = made.filter((m) => !m.existed), old = made.filter((m) => m.existed);
    const lines = [
      fresh.length ? `✅ Added ${fresh.length} card${fresh.length === 1 ? '' : 's'} on ${p.creator}'s board and sent the script writer the brief${fresh.length === 1 ? '' : 's'}:\n${fresh.map((m) => `• ${m.title}: ${m.url}`).join('\n')}` : null,
      old.length ? `${fresh.length ? '' : '👍 Nothing new to add. '}Already on the board with this brief, so I didn't make another card:\n${old.map((m) => `• ${m.title}: ${m.url}`).join('\n')}` : null,
      p.missing ? `Still to come: ${p.missing} more. Send their briefs and I'll add them.` : null,
    ].filter(Boolean);
    await say(st, lines.join('\n'));
  } catch (e) { p.resolved = 'failed'; await say(st, `⚠️ I couldn't add them: ${e.message}`); }
}

// ---------- a brand's script feedback forwarded on WhatsApp ----------
// Chris pastes the brand's notes in the creator group, Harsh forwards them here: the PM says whose script it is and,
// on ✏️, sends the notes to the script writer exactly like script-change emails (Discord ping, notes on the card, card back to Script Draft).
const pendingNotes = (st) => [...st.messages].reverse().slice(0, 12).find((x) => x.meta === 'notes-confirm' && !x.resolved && Date.now() - Date.parse(x.at) < 6 * 36e5);
async function offerScriptNotes(st, t, x, deals, roster) {
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const key = norm(x.brand).slice(0, 6);
  const deal = key && deals.find((d) => norm(d.brand).includes(key) && (!x.creator || d.creator === x.creator));
  const creator = x.creator || deal?.creator || null;
  const entry = { role: 'assistant', meta: 'notes-confirm', notes: t.slice(0, 6000), brand: deal?.brand || x.brand, creator, at: new Date().toISOString() };
  // Notes on the edited video go to the editor, not the script writer: subtitles, logos, shots, timestamps, or a video that is
  // already edited (Inworld × Chris, Nov 22: "subtitle says nWorld … drop our logo into the video" was offered to the script writer)
  entry.video = looksLikeCutNotesSync(t) || /\b(subtitles?|captions?|logo|in the video|into the video|the cut|frame\.io|f\.io)\b/i.test(t) || await videoIsEdited(entry.brand, creator).catch(() => false);
  entry.content = entry.video ? `🎬 *Video changes: ${entry.brand || 'brand?'} × ${creator || 'whose?'}*\n• ${x.gist}` : `✏️ *Script feedback: ${entry.brand || 'brand?'} × ${creator || 'whose?'}*\n• ${x.gist}`;
  st.messages.push(entry);
  await saveState(st); // saved before the buttons go out, so a quick tap finds it
  if (!creator) {
    entry.whose = true;
    await sendText(st.person.number, `${entry.content}\n\nWhose script is this? Reply with the creator's name (${roster.join(', ')}).`);
  } else {
    await sendNotesButtons(st, entry);
  }
  return true;
}
function sendNotesButtons(st, p, lead = '') {
  return p.video
    ? sendButtons(st.person.number, `${lead || p.content}\n\nSend it to the editor? I'll put the changes on the Edit Tracker row (status Changes), post them in the editor's video thread and move the card to 8- Changes.\nScript notes instead? Reply "script". Wrong creator? Reply with the right name.`, [{ id: 'vidnoteson', title: '🎬 Send to editor' }, { id: 'notesno', title: '✖️ Don\'t send' }])
    : sendButtons(st.person.number, `${lead || p.content}\n\nSend it to the script writer? I'll ping him on Discord with the notes, add them to the video card and move the card back to Script Draft.\nVideo changes instead? Reply "video". Wrong creator? Just reply with the right name.`, [{ id: 'noteson', title: '✏️ Send to the script writer' }, { id: 'notesno', title: '✖️ Don\'t send' }]);
}
// The brand's video already has an edit (an Edit Tracker row past editing): its notes are for the editor
async function videoIsEdited(brand, creator) {
  if (!brand) return false;
  const { findIntakeRowByBrand } = await import('../lib/intake.js');
  const row = await findIntakeRowByBrand(brand, creator);
  return !!row && ['In Review', 'Send to Brand', 'With Brand', 'Changes', 'To Post'].includes(row.status);
}
async function sendVideoNotes(st) {
  const p = await findPending(st, pendingNotes);
  if (!p) { await say(st, 'Those notes are no longer waiting. Forward them again.'); return; }
  if (!p.creator) { await say(st, 'Whose video is it? Reply with the creator\'s name.'); return; }
  p.resolved = 'sending'; await saveState(st);
  try {
    const { sendVideoChanges } = await import('../lib/inbox.js');
    const r = await sendVideoChanges({ brand: p.brand, creator: p.creator, feedback: p.notes });
    p.resolved = 'sent';
    await say(st, `✅ Sent *${r.deal}*'s video changes to ${r.editor || 'the editor'} (Edit Tracker row set to Changes${r.video ? `, card moved to ${r.video}` : ''}).`);
  } catch (e) { p.resolved = 'failed'; await say(st, `⚠️ I couldn't send it: ${e.message}`); }
}
async function sendScriptNotes(st) {
  const p = await findPending(st, pendingNotes);
  if (!p) { await say(st, 'Those notes are no longer waiting. Forward them again.'); return; }
  if (!p.creator) { await say(st, 'Whose script is it? Reply with the creator\'s name.'); return; }
  p.resolved = 'sending'; await saveState(st);
  const { resendScriptChanges } = await import('../lib/inbox.js');
  const { forScriptWriter } = await import('../lib/briefs.js');
  try {
    const r = await resendScriptChanges({ brand: p.brand, creator: p.creator, feedback: forScriptWriter(p.notes) });
    p.resolved = 'sent';
    await say(st, `✅ Sent *${r.deal}*'s script notes to the script writer${r.ok ? '' : ' (the Discord ping failed, but the notes are on the video card)'}.${r.video ? ` Card moved to ${r.video}.` : ''}`);
  } catch (e) { p.resolved = 'failed'; await say(st, `⚠️ I couldn't send it: ${e.message}. Tell me the brand name as it is on the board and I'll try again.`); }
}

async function askWhose(st) {
  const p = await findPending(st, pendingDeal);
  if (!p) { await say(st, 'That deal is no longer waiting. Forward it again.'); return; }
  const { BOARDS } = await import('../lib/tools.js');
  p.whose = true; p.creator = null; p.dealId = null;
  await say(st, `Whose deal is it? Reply with the creator's name (${BOARDS.map((b) => b.creator).join(', ')}).`);
}

async function fileNewDeal(st, channel = 'WhatsApp') {
  const p = await findPending(st, pendingDeal);
  if (!p) { await say(st, 'That deal is no longer waiting. Forward it again.'); return; }
  if (!p.creator) { await askWhose(st); return; }
  p.resolved = 'filing';
  await saveState(st);
  const { briefFromText } = await import('../lib/briefs.js');
  const r = await briefFromText({ text: `From: ${p.creator} (forwarded on WhatsApp by ${st.person.name})\nDate: ${new Date().toISOString()}\n\n${p.dealText}`, subject: `${p.brand || 'Brand'} brand deal`, dealId: p.dealId, creator: p.creator, channel });
  p.resolved = 'filed';
  const link = r.video || r.card || r.url || r.deal;
  const done = r.action === 'needs_help' ? `⚠️ I couldn't file it: ${r.why || 'unknown reason'}.` : `✅ Filed *${p.brand} × ${p.creator}*.${r.action === 'updated' ? ' The brief was added to the existing deal and card.' : ` New deal (marked Needs Check so you can add the rate) and a card on the board with the brief. The script writer has been told.`}${channel === 'WhatsApp' ? `\nHandled on WhatsApp: I won't email the brand. When the cut is ready I'll send you the link here to pass on.` : `\nHandled on email: add the brand's email on the deal so I can follow up.`}${''}${link ? `\n${link}` : ''}`;
  await say(st, done);
}

// Posted, Invoiced, Paid or Lost: a new brief for this brand opens its own deal (rule 42, Higgsfield x Chris, Nov 16)
export function isFinishedStage(stage) { return /^(posted|invoiced|paid|lost|closed)/i.test(String(stage || '').trim()); }


// Only a link (or links), no words: Harsh's forwarded Acrobat contract became a Framia Pro × Duncan reply (Nov 30)
export function isBareLink(text) {
  const t = String(text || '').trim();
  return /^https?:\/\/\S+(\s+https?:\/\/\S+)*$/i.test(t);
}
export const CONTRACT_LINK = /acrobat\.adobe\.com|docusign|pandadoc|hellosign|dropboxsign|adobesign|echosign|signnow|yousign|docsend|zoho\.\w+\/sign/i;
export function linkTitleFrom(html = '') {
  const og = String(html).match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) || String(html).match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
  const tt = String(html).match(/<title[^>]*>([^<]+)<\/title>/i);
  return String((og && og[1]) || (tt && tt[1]) || '').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim().slice(0, 160);
}
async function onBareLink(st, text) {
  const url = String(text).trim().split(/\s+/)[0];
  let title = '';
  try {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(url, { signal: ctl.signal, headers: { 'user-agent': 'WhatsApp/2.23 (link preview)' } }); clearTimeout(tm);
    if (r.ok) title = linkTitleFrom((await r.text()).slice(0, 200000));
  } catch { /* no title, ask anyway */ }
  const contract = CONTRACT_LINK.test(url) || /agreement|contract|\bsow\b|terms/i.test(title);
  const what = title ? `*${title}*` : 'that link';
  await say(st, contract
    ? `📄 Got ${what}. It looks like a contract to sign. I haven't emailed anyone. Tell me what to do with it, e.g. "file this contract for Emergent × Chris" (I never sign it myself).`
    : `🔗 Got ${what}. I haven't emailed anyone because it doesn't say which deal it's for. Tell me what to do with it, e.g. "send this to Atoms × Lindsay".`);
}

// ---------- reel intake (lib/reelwa.js) ----------
async function onReels(st, text, own = text) {
  // Each name in the burst takes its own links (groupReels); a burst with one name or none is one group, as before
  const groups = groupReels(text, stickyCreator(st.messages));
  for (const g of groups) await fileGroup(st, g, own);
}
async function fileGroup(st, { creator, links: asked, named: isNamed }, own) {
  const named = isNamed ? creator : null;
  // Links another run has already done or claimed for this creator don't count (takenLinks, claimOwner in lib/reelwa.js).
  // Per creator: the same reel can go to two boards (Harsh, Dec 17: the "MOTION" reel, added to David's board, was sent
  // again for Suleiman and silently dropped).
  const fresh = await loadState(st.person, { fresh: true }).catch(() => st);
  const all = [...st.messages, ...fresh.messages];
  const taken = takenLinks(all, Date.now(), creator);
  const sent = [...new Set([...asked, ...(creator ? missedLinks(all, creator) : [])])];
  let links = sent.filter((l) => !taken.has(l));
  // A link in his newest message that was already added: say so, don't go quiet. Links repeated from earlier messages
  // of the same burst stay quiet (those runs answer for them).
  const again = reelLinks(own).filter((l) => asked.includes(l) && taken.has(l) && !takenLinks(all, Date.now(), creator, { claimsOnly: true }).has(l));
  if (!links.length) {
    if (again.length && creator) await say(st, again.map((l) => `↩️ Already added to ${creator}'s board earlier today: ${l}`).join('\n'));
    return;
  }
  if (!creator) {
    const ask = `🎬 Got ${links.length === 1 ? 'the reel' : `${links.length} reels`}. Which creator ${links.length === 1 ? 'is it' : 'are they'} for? Reply with the name (${NAMES.join(', ')}).`;
    await sendText(st.person.number, ask);
    st.messages.push({ role: 'assistant', content: ask, meta: 'reel-ask', reels: links, at: new Date().toISOString() });
    return;
  }
  links = await claimReels(st, links, creator);
  if (!links.length) return;
  if (named) st.messages.push({ role: 'assistant', content: `(reels now go to ${named})`, meta: 'reel-creator', creator: named, at: new Date().toISOString() });
  const lines = await addReels(creator, links, st.person.name);
  if (again.length) lines.push(...again.map((l) => `↩️ Already added to ${creator}'s board earlier today: ${l}`));
  if (lines.length) { await say(st, lines.join('\n')); Object.assign(st.messages[st.messages.length - 1], { meta: 'reel-done', links, creator }); }
  else st.messages.push({ role: 'assistant', content: `(reels already handled: ${links.length})`, meta: 'reel-done', links, creator, at: new Date().toISOString() });
}

// Claims the links in the chat, waits for other runs to claim theirs, and keeps the links this run claimed first
async function claimReels(st, links, creator) {
  const claim = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  st.messages.push({ role: 'assistant', content: `(reel claim ${claim})`, meta: 'reel-claim', claim, links, creator, at: new Date().toISOString() });
  await saveState(st);
  await pause(2500);
  const after = await loadState(st.person, { fresh: true }).catch(() => st);
  // No claim on record at all means two saves crossed and ours was the one overwritten while nobody else claimed it
  return links.filter((l) => { const o = claimOwner(after.messages, l, Date.now(), creator); return o === claim || o === null; });
}

async function onReelCreator(st, creator) {
  const waiting = waitingReels(st.messages);
  st.messages.push({ role: 'assistant', content: `(reels now go to ${creator})`, meta: 'reel-creator', creator, at: new Date().toISOString() });
  if (!waiting.length) {
    await say(st, `👍 Reels you send now go to ${creator}'s board (for the next 6 hours, or until you name someone else).`);
    return;
  }
  const mine = await claimReels(st, waiting, creator);
  if (!mine.length) return;
  const lines = await addReels(creator, mine, st.person.name);
  if (!lines.length) return;
  await say(st, lines.join('\n'));
  Object.assign(st.messages[st.messages.length - 1], { meta: 'reel-done', links: mine, creator });
}

// ---------- is this message the answer to the open brand question? (Harsh, Dec 17) ----------
// Sure only when he swipe-replies, names the brand, or it's a bare ack (which answerInfoAsk already turns down). Pure.
export function answerIsSure(ask, replyTo, text = '', file = null) {
  if (replyTo) return true;
  if (!file && isBareAck(text)) return true;
  const b = brandKey(ask?.infoAsk?.brand || '');
  return b.length >= 3 && brandKey(text).includes(b);
}
async function confirmAnswer(st, ask, text, file) {
  const a = ask.infoAsk || {};
  const what = file ? `the file *${file.filename || 'you sent'}*` : `"${String(text).slice(0, 300)}"`;
  const sent = await sendButtons(st.person.number, `Is ${what} your answer to *${a.brand || 'the brand'}*'s question (${String(a.need || '').slice(0, 120)})? If yes, I'll draft the email from it.`, [{ id: `ansyes:${Date.parse(ask.at)}`, title: '✅ Yes, use it' }, { id: `ansno:${Date.parse(ask.at)}`, title: '✖️ No' }]);
  st.messages.push({ role: 'assistant', content: `Asked if that answers ${a.brand || 'the brand'}'s question`, meta: 'answer-confirm', askAt: ask.at, text, file, wid: sentId(sent), at: new Date().toISOString() });
}
