// Editor questions on sponsored videos, answered in Discord without Harsh (Harsh, Dec 20: "when the editor has a doubt,
// he calls me ... I want this to be taken care of by him and the brand, on the Discord itself").
//
// 1. The editor asks in the video's own thread: he taps ✅ on his own message (or uses ❓, a @mention of the PM, or a
//    real question ending in "?"). ✅ means "put this to the brand".
// 2. The PM looks for the answer in what the brand already said (the cut notes on the EDIT TRACKER row and the deal's
//    email thread). Found: it replies in the thread quoting the brand's exact words. The quote must really be there.
// 3. Not found: it writes a short question for the brand in the deal's email thread and shows it in Discord. The editor
//    taps ✅ on it (or replies "send"; "edit: <new wording>" rewords it). His tick is the approval; Harsh is not asked.
// 4. The brand's next email on that deal comes back into the same thread, tagging the editor.
// 5. Harsh hears only when the question is about money, the deadline or the contract, or the brand hasn't answered
//    within a working day.
import { notion, plain } from './notion.js';
import { DS } from './tools.js';
import { workMs, niceIst } from './editorloop.js';

const H = 36e5;
const LIVE_STATUSES = ['Assigned', 'Claude running', 'Manual editing', 'Editor review', 'In Review', 'Send to Brand', 'With Brand', 'Changes', 'To Post'];
const MARK_RE = /-# PM editorq · ([0-9a-f-]{32,36}) · (\d{15,})/;
const ANSWER_WAIT = 9 * H; // one working day (9-7 IST)
export const HARSH_TOPICS = ['money', 'deadline', 'contract'];

// Is this thread message an editor's question for the PM? Pure.
export function isQuestion(msg, { botId = '' } = {}) {
  if (!msg || msg.author?.bot || (botId && msg.author?.id === botId)) return false;
  const t = String(msg.content || '').trim();
  if (t.length < 8) return false;
  if (/^(send|edit:)/i.test(t)) return false;
  if (t.includes('❓')) return true;
  if (botId && (msg.mentions || []).some((u) => u.id === botId)) return true;
  // A real question, not "done?" or a time ("11am?") answering the reminder
  return /\?\s*$/.test(t) && t.replace(/[^a-z]/gi, '').length >= 12;
}

// The green tick ✅ is the editor's button (Harsh, Dec 20): ticked on his own message = "ask the brand this";
// ticked on the PM's draft = "send it". A tick counts when someone other than the PM put it there. Pure.
export const TICK = '✅';
export function ticked(msg) {
  return (msg?.reactions || []).some((r) => r.emoji?.name === TICK && ((r.count || 0) >= 2 || (r.count >= 1 && !r.me)));
}

// A ticked message must say something worth putting to a brand: never "done", "ok", a time or a link alone. Pure.
export function worthAsking(text) {
  const t = String(text || '').replace(/https?:\/\/\S+/g, '').trim();
  return t.replace(/[^a-z]/gi, '').length >= 15 && !/^(done|ok|okay|noted|sure|yes|thanks|thank you|on it|will do)\b/i.test(t);
}

// The quote the reader gives must be in the brand's own words, or it doesn't count. Pure.
const flat = (s) => String(s || '').toLowerCase().replace(/[“”"'’‘`*_>]/g, '').replace(/\s+/g, ' ').trim();
export function quoteIsReal(quote, sources) {
  const q = flat(quote);
  return q.length >= 12 && flat(sources).includes(q);
}

// The email to the brand: fixed wording around the editor's question. Pure.
export function questionEmail({ greeting = 'Hi,', title, question, note, creator }) {
  return [greeting, '', `Quick question from our editor on ${title}, so we get your notes exactly right:`, '', question.trim(),
    note ? `\n(This is about your note: "${note.trim()}")` : null, '', 'Thanks,', `${creator ? creator + "'s" : 'The'} Team`].filter((x) => x !== null).join('\n');
}

// The editor's reply to the draft shown in the thread: send, edit, or nothing yet. Pure.
export function editorReply(messages, markId, editorId, mark = null) {
  if (mark && ticked(mark)) return { type: 'send', id: `tick-${markId}` };
  const after = (messages || []).filter((m) => BigInt(m.id) > BigInt(markId) && !m.author?.bot && (!editorId || m.author?.id === editorId));
  for (const m of after.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))) {
    const t = String(m.content || '').trim();
    if (/^edit:\s*\S/i.test(t)) return { type: 'edit', text: t.replace(/^edit:\s*/i, ''), id: m.id };
    if (/^(send|yes,? send|send it|ok send)\b/i.test(t)) return { type: 'send', id: m.id };
  }
  return null;
}

async function readAnswer({ question, notes, thread, title, brand }) {
  const { claude, HAIKU } = await import('./claude.js');
  const out = await claude({
    _job: 'editor-question', model: HAIKU, max_tokens: 500,
    system: 'You help a video editor on a sponsored video. Answer only from what the brand wrote below, never from general knowledge. If the brand did not say it, answered is false. quote must be copied word for word from the brand\'s text.',
    tools: [{ name: 'answer', description: 'Answer the editor', input_schema: { type: 'object', properties: {
      answered: { type: 'boolean', description: 'true only if the brand already answered this in their own words below' },
      answer: { type: 'string', description: 'If answered: one or two plain sentences for the editor' },
      quote: { type: 'string', description: 'If answered: the brand\'s exact words that answer it, copied verbatim' },
      topic: { type: 'string', enum: ['creative', 'money', 'deadline', 'contract', 'other'] },
      question_for_brand: { type: 'string', description: 'If not answered: the editor\'s question rewritten as one or two clear, polite sentences for the brand, same meaning, no new asks' },
      note_it_refers_to: { type: 'string', description: 'The brand note the question is about, copied verbatim from below, or empty' },
    }, required: ['answered', 'topic'] } }],
    tool_choice: { type: 'tool', name: 'answer' },
    messages: [{ role: 'user', content: `Video: ${title} (sponsor: ${brand})\n\nEditor's question:\n${question}\n\nBrand's notes on the cut:\n${notes || '(none)'}\n\nThe email thread with the brand (newest last):\n${thread || '(none)'}` }],
  });
  return (out.content || []).find((c) => c.type === 'tool_use')?.input || {};
}

const rowOf = (p) => ({
  id: p.id, title: plain(p.properties?.['Video Title']) || 'this video', creator: plain(p.properties?.Creator), editor: plain(p.properties?.Editor),
  status: plain(p.properties?.Status), videoId: plain(p.properties?.['Video ID']),
  notes: [plain(p.properties?.['Brand Feedback']), plain(p.properties?.['Approval Note'])].filter(Boolean).join('\n\n'),
  thread: ['Editor Thread ID', 'Video Thread ID', 'Discord Thread ID'].map((n) => plain(p.properties?.[n])).find((x) => /^\d{15,}$/.test(x || '')) || '',
});

export async function editorQuestions({ dry = false } = {}) {
  if (!process.env.DISCORD_BOT_TOKEN) return [];
  const { discordApi, editorMention } = await import('./editorthreads.js');
  const { claimOnce, openDeals, discord, card } = await import('./briefs.js');
  const { pickDealForRow, greetingFor } = await import('./brandsend.js');
  const me = await discordApi('GET', '/users/@me').catch(() => null);
  const r = await notion('POST', `/data_sources/${DS.tracker}/query`, { page_size: 100, filter: { or: LIVE_STATUSES.map((x) => ({ property: 'Status', select: { equals: x } })) } });
  const deals = await openDeals({ withClosed: true }).catch(() => []);
  const now = Date.now();
  const out = [];
  for (const p of r.results || []) {
    if (p.in_trash) continue;
    const row = rowOf(p);
    if (!row.thread) continue;
    const deal = pickDealForRow(row, deals);
    if (!deal?.threadId) continue; // sponsored videos with a brand email thread only
    try {
      const msgs = await discordApi('GET', `/channels/${row.thread}/messages?limit=50`);
      const at = await editorMention(row.editor, row.thread).catch(() => '');
      const editorId = at.replace(/\D/g, '');
      const post = (content, tag = false) => discordApi('POST', `/channels/${row.thread}/messages`, { content: ((tag && at ? at + ' ' : '') + content).slice(0, 1990), allowed_mentions: { users: tag && editorId ? [editorId] : [] } });
      const fresh = (m) => now - Date.parse(m.timestamp) < 3 * 24 * H;

      // A. New questions
      for (const m of msgs.filter((x) => fresh(x) && !x.author?.bot && x.author?.id !== me?.id && ((ticked(x) && worthAsking(x.content)) || isQuestion(x, { botId: me?.id })))) {
        if (msgs.some((x) => x.author?.id === me?.id && BigInt(x.id) > BigInt(m.id) && String(x.content || '').includes(`q:${m.id}`))) continue;
        if (dry) { out.push(`${row.title}: would answer "${String(m.content).slice(0, 80)}"`); continue; }
        if (!(await claimOnce(`Editor question · ${m.id}`, 24 * 14).catch(() => false))) continue;
        const { readTranscript } = await import('./memory.js');
        const thread = await readTranscript(deal.id, 12000).catch(() => '');
        const question = String(m.content).replace(/<@!?\d+>/g, '').replace('❓', '').trim();
        const wantsBrand = ticked(m); // ✅ on his own message: he wants this put to the brand, even if they covered it
        const a = await readAnswer({ question, notes: row.notes, thread, title: row.title, brand: deal.brand });
        const sources = `${row.notes}\n${thread}`;
        const covered = a.answered && a.quote && quoteIsReal(a.quote, sources);
        if (covered && wantsBrand) await post(`Heads up, the brand may have covered this already:\n> ${a.quote.trim().replace(/\n/g, '\n> ')}\nHere's the question for them anyway.`, false);
        if (covered && !wantsBrand) {
          await post(`💬 The brand already answered this:\n> ${a.quote.trim().replace(/\n/g, '\n> ')}\n${a.answer ? a.answer.trim() + '\n' : ''}If that doesn't settle it, ask again with ❓ and I'll put the question to ${deal.brand}.\n-# PM answer · q:${m.id}`, true);
          out.push(`${row.title}: answered from the brand's notes`);
          continue;
        }
        if (HARSH_TOPICS.includes(a.topic)) {
          await post(`This one is about ${a.topic}, so I've passed it to Harsh to answer.\n-# PM answer · q:${m.id}`, true);
          await discord(`❓ ` + card(`${row.editor || 'The editor'} has a ${a.topic} question on ${row.title} (${deal.brand})`, [question.slice(0, 300), `Answer in the video thread: https://discord.com/channels/@me/${row.thread}`]), 'pm').catch(() => {});
          out.push(`${row.title}: ${a.topic} question, told Harsh`);
          continue;
        }
        const ask = String(a.question_for_brand || question).trim();
        const note = a.note_it_refers_to && quoteIsReal(a.note_it_refers_to, sources) ? a.note_it_refers_to : '';
        const body = questionEmail({ greeting: greetingFor(deal.brandEmail), title: row.title, question: ask, note, creator: deal.creator });
        const { createDraft } = await import('./outbox.js');
        const d = await createDraft({ kind: 'Reply', deal, subject: `Re: ${deal.threadSubject || deal.brand}`, body, video: deal.linkedVideo, why: `Needs you: editor question from Discord, sends when ${row.editor || 'the editor'} replies "send" in the video thread [editorq:${m.id}]`, notify: false });
        if (!d?.id) { await post(`I couldn't write the question for ${deal.brand} (${d?.reason || 'no draft'}). Ask Harsh this one.`, true); continue; }
        const shown = await post(`${wantsBrand ? `Here's the email to ${deal.brand}` : `I couldn't find the answer in what ${deal.brand} sent, so here's a question for them`}:\n\`\`\`\n${body.slice(0, 1400)}\n\`\`\`\nTap ${TICK} below to send it to ${deal.brand}, or reply **edit:** followed by your own wording.\n-# PM editorq · ${d.id} · ${m.id} · q:${m.id}`, true);
        if (shown?.id) await discordApi('PUT', `/channels/${row.thread}/messages/${shown.id}/reactions/${encodeURIComponent(TICK)}/@me`).catch(() => {});
        out.push(`${row.title}: question for ${deal.brand} waiting on the editor`);
      }

      // B. The editor's send / edit on a question shown in the thread
      for (const mark of msgs.filter((x) => x.author?.id === me?.id && MARK_RE.test(String(x.content || '')))) {
        const [, draftId] = MARK_RE.exec(mark.content);
        const rep = editorReply(msgs, mark.id, editorId, mark);
        if (!rep || dry) continue;
        if (!(await claimOnce(rep.type === 'send' ? `Editor question · send · ${draftId}` : `Editor question · edit · ${rep.id}`, 24 * 14).catch(() => false))) continue;
        const O = await import('./outbox.js');
        if (rep.type === 'edit') {
          const cur = await O.readDraftById(draftId).catch(() => null);
          if (!cur || cur.status !== 'Draft') { await post('That question was already sent or dropped, so there is nothing to edit. Ask a new one with ❓.', true); continue; }
          const body = questionEmail({ greeting: greetingFor(deal.brandEmail), title: row.title, question: rep.text, creator: deal.creator });
          await O.saveDraft(draftId, { body });
          const up = await post(`Updated:\n\`\`\`\n${body.slice(0, 1400)}\n\`\`\`\nTap ${TICK} below to send it to ${deal.brand}.\n-# PM editorq · ${draftId} · ${rep.id}`, true);
          if (up?.id) await discordApi('PUT', `/channels/${row.thread}/messages/${up.id}/reactions/${encodeURIComponent(TICK)}/@me`).catch(() => {});
          continue;
        }
        try {
          await O.approveAndSend(draftId);
          await claimOnce(`Editor question · open · ${deal.id} · ${row.thread}`, 24 * 14, JSON.stringify({ at: new Date().toISOString(), title: row.title, brand: deal.brand }));
          await post(`📨 Sent to ${deal.brand}. Their answer will come back here in this thread.`, true);
          out.push(`${row.title}: editor sent the question to ${deal.brand}`);
        } catch (e) { await post(`It didn't send: ${String(e.message).slice(0, 200)}. Ask Harsh if it keeps failing.`, true); }
      }
    } catch (e) { console.error('editor questions', row.title, e.message); }
  }

  // C. Brand answers back to the thread, and a nudge to Harsh if none in a working day
  if (!dry) {
    const open = await notion('POST', `/data_sources/${DS.agentLog}/query`, { page_size: 30, filter: { and: [{ property: 'Event', title: { starts_with: 'Editor question · open · ' } }, { timestamp: 'created_time', created_time: { after: new Date(now - 14 * 24 * H).toISOString() } }] } }).catch(() => ({ results: [] }));
    for (const o of open.results || []) {
      const [, dealId, thread] = (plain(o.properties?.Event) || '').match(/open · ([0-9a-f-]+) · (\d+)/) || [];
      if (!dealId || !thread) continue;
      let info = {}; try { info = JSON.parse(plain(o.properties?.Details) || '{}'); } catch { /* old row */ }
      const sentAt = Date.parse(info.at || o.created_time);
      const deal = deals.find((d) => String(d.id).replace(/-/g, '') === dealId.replace(/-/g, ''));
      if (!deal) continue;
      const dp = await notion('GET', `/pages/${dealId}`).catch(() => null);
      const lastBrand = Date.parse(dp?.properties?.['Last Brand Reply']?.date?.start || '') || 0;
      const done = await notion('POST', `/data_sources/${DS.agentLog}/query`, { page_size: 1, filter: { property: 'Event', title: { equals: `Editor question · answered · ${dealId} · ${thread} · ${sentAt}` } } }).then((x) => (x.results || []).length).catch(() => 0);
      if (done) continue;
      if (lastBrand > sentAt) {
        if (!(await claimOnce(`Editor question · answered · ${dealId} · ${thread} · ${sentAt}`, 24 * 30).catch(() => false))) continue;
        const { readTranscript } = await import('./memory.js');
        const t = await readTranscript(deal.id, 6000).catch(() => '');
        const lastBlock = t.split(/\n\n(?=📨 )/).filter((b) => /· brand/.test(b)).pop() || '';
        const text = lastBlock.replace(/<br\s*\/?>/gi, '\n').replace(/^📨[^\n]*\n?/, '').split(/\n\s*(?:On .{0,200}wrote:|.{0,200}写道[:：])/)[0].trim();
        const { discordApi } = await import('./editorthreads.js');
        await discordApi('POST', `/channels/${thread}/messages`, { content: `📬 **${deal.brand} answered:**\n> ${(text || '(see the email thread)').slice(0, 1500).replace(/\n/g, '\n> ')}`.slice(0, 1990), allowed_mentions: { parse: ['users'] } }).catch(() => {});
        out.push(`${info.title || deal.brand}: brand's answer posted to the thread`);
      } else if (workMs(sentAt, now) >= ANSWER_WAIT && await claimOnce(`Editor question · late · ${dealId} · ${thread} · ${sentAt}`, 24 * 30).catch(() => false)) {
        await discord(`⏳ ` + card(`${deal.brand} hasn't answered the editor's question on ${info.title || deal.brand}`, [`Sent ${niceIst(sentAt)} in the brand thread`, 'Nudge them, or decide it yourself in the video thread']), 'pm').catch(() => {});
        out.push(`${info.title || deal.brand}: no brand answer in a working day, told Harsh`);
      }
    }
  }
  return out;
}
