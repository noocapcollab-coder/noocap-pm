// Ad code collector (Harsh, Dec 24), built on that day's real threads: KooKo x Valeri (codes asked, then a repost asked),
// Fotor x Chris (code already sent by hand) and Fotor x Duncan (the ask was cut from the saved email).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
process.env.PM_HOOK_SECRET ||= 'test-secret-test-secret';
const A = await import('../lib/adcodes.js');
const { autoSendDue } = await import('../lib/invoicing.js');
const { checkDraft } = await import('../lib/outbox.js');

const IG = 'adcode-Q9jTBBuibIFZfDZ9fOtI43W3b_e4JxXdv1HLuYAmFVF-iOrgxEc3_2Vvw4nF-uiETg';
const TT = '#gk1hw8aZ+/abc123DEF456ghi789==';
const line = (date, who, body) => `📨 ${date} · ${who} · Re: collab\n${body}`;
const kooko = A.entries([
  line('2026-11-26', 'brand ("creators" <creators@kooko.ai>)', 'Posting Requirements:\n grant a 30-day ad authorization'),
  line('2026-12-21', 'brand ("creators" <creators@kooko.ai>)', 'After you post, please send us:\n\n  1.\nAll the post links (IG & TT & YT & FB)\n  2.\nThe ad codes for Instagram, TikTok\n'),
  line('2026-12-22', 'us (NOOCAP)', "Thanks for the approval! We'll share every post link and the ad codes here in this thread as soon as it's live."),
]);
const memory = 'HISTORY:\n2026-12-21 brand approved caption and provided bio link/posting instructions.\n2026-12-24 brand asked to delete and repost on Friday due to missing bio link.\n\nOPEN NOW: We owe: rescheduling the post.';
const now = Date.parse('2026-12-24T12:00:00Z');
const deal = { id: '424508e9-9dda-81d6-bfa2-f2cfc63f314b', brand: 'KooKo AI', creator: 'Valeri', stage: 'Posted', platforms: ['Instagram', 'TikTok', 'YouTube Shorts'], deliverables: '1 Instagram Reel + 1 TikTok + 1 YouTube Short + 1 Facebook post', postedLinks: 'https://www.tiktok.com/@valeridoesai/video/77 https://www.youtube.com/watch?v=0Hu' };

test("the ask is read from the brand's list, and our promise is not a code", () => {
  assert.deepEqual(A.codeAsk(kooko), { platforms: ['Instagram', 'TikTok'], days: 30, date: '2026-12-21', future: true });
});
test('a code sent by hand after the ask closes it (Fotor x Chris)', () => {
  const l = [line('2026-12-22', 'brand ("Marina Xu" <m@fotor.me>)', 'Also, could you please share the Ads Code with us as soon as possible?')];
  assert.deepEqual(A.codeAsk(A.entries(l)).platforms, []);
  assert.equal(A.codeAsk(A.entries([...l, line('2026-12-23', 'us (NOOCAP)', `Here's the Fotor\n${IG}`)])), null);
});
test('a thank-you is not a new ask, and a refused platform is dropped', () => {
  assert.equal(A.codeAsk(A.entries([line('2026-12-23', 'brand ("x" <x@x.co>)', 'Thanks for the ad code!')])), null);
  const l = A.entries([line('2026-12-01', 'us (NOOCAP)', 'We cannot grant YouTube ad rights or provide YouTube ad codes.'), line('2026-12-02', 'brand ("x" <x@x.co>)', 'Please send the ad codes for TikTok and YouTube.')]);
  assert.deepEqual(A.codeAsk(l).platforms, ['TikTok']);
});
test('a repost request makes the old links worthless and holds the invoice until the new ones are in', () => {
  const d = { ...deal, memory };
  assert.equal(A.repostPending(d, now), '2026-12-24');
  assert.equal(A.repostPending({ ...d, repostedDate: '2026-12-25' }, now), '');
  const draft = [{ part: 'final', status: 'draft' }];
  assert.equal(autoSendDue({ ...deal, memory: '' }, draft), true);
  const fresh = memory.replaceAll('2026-12-24', new Date().toISOString().slice(0, 10));
  assert.equal(autoSendDue({ ...deal, memory: fresh }, draft), false);
  const miss = A.missingFor({ ...deal, memory: fresh }, A.codeAsk(kooko));
  assert.deepEqual(miss.links, ['Instagram', 'TikTok', 'YouTube', 'Facebook']);
  assert.match(A.forwardText(deal, miss, 'https://x.co'), /delete the video and post it again/);
});
test('what is missing shrinks as codes come in', () => {
  const ask = A.codeAsk(kooko);
  assert.deepEqual(A.missingFor(deal, ask, ['Instagram', 'TikTok']), { repost: '', old: false, codes: ['Instagram', 'TikTok'], links: ['Instagram'], days: 30 });
  assert.deepEqual(A.missingFor({ ...deal, adCodes: `Instagram: ${IG}` }, ask).codes, ['TikTok']);
  assert.deepEqual(A.missingFor({ ...deal, adCodes: `TikTok: ${TT}` }, { platforms: [] }).codes, []);
});
test('codes pasted on WhatsApp land under the right platform (SpeakOn, Dec 23)', () => {
  assert.deepEqual(A.parseCodes(`Chris SpeakOn\nInstagram - ${IG}\nTikTok ${TT}\nraise the invoice`, ['Instagram', 'TikTok']), { Instagram: IG, TikTok: TT });
  assert.deepEqual(A.parseCodes(`${TT}`, ['TikTok']), { TikTok: TT });
  assert.deepEqual(A.parseCodes('ok will ask him https://www.instagram.com/reel/DhIYCw0sANZ1234567890abc/', ['Instagram']), {});
});
test('the email carries every code word for word and passes the draft checks', () => {
  const codes = `Instagram: ${IG}\nTikTok: ${TT}`;
  const body = A.emailBody(deal, { links: 'Instagram: https://www.instagram.com/reel/abc/', codes, name: 'Sophia' });
  const c = checkDraft({ body, creator: 'Valeri', threadId: '1' });
  assert.deepEqual(c.issues, []);
  assert.ok(c.body.includes(IG) && c.body.includes(TT));
});
test("a creator's link opens only its own deal", () => {
  const u = new URL(A.codesLink(deal.id));
  assert.equal(A.linkValid(u.searchParams.get('d'), u.searchParams.get('k')), true);
  assert.equal(A.linkValid('0'.repeat(32), u.searchParams.get('k')), false);
  assert.equal(A.linkValid(u.searchParams.get('d'), ''), false);
});
test('reminders are spaced out and stop after five', () => {
  const at = (d) => ({ created_time: new Date(now - d * 864e5).toISOString() });
  assert.equal(A.askRound([], now), 1);
  assert.equal(A.askRound([at(0.2)], now), 0);
  assert.equal(A.askRound([at(1)], now), 2);
  assert.equal(A.askRound([at(2.5), at(1.5)], now), 3);
  assert.equal(A.askRound([at(9), at(8), at(7), at(5), at(2)], now), 0);
});
test('the page and the endpoint are wired', () => {
  assert.match(readFileSync(new URL('../codes.html', import.meta.url), 'utf8'), /\/api\/codes/);
  assert.match(readFileSync(new URL('../lib/heartbeat.js', import.meta.url), 'utf8'), /sweepAdCodes\(deals/);
});
test('ordinary chat after a code ask is not taken as the answer', async () => {
  const { infoAskFor } = await import('../api/whatsapp.js');
  const m = { role: 'assistant', meta: 'info-ask', content: 'x', at: new Date().toISOString(), infoAsk: { brand: 'KooKo AI', creator: 'Valeri', codes: ['TikTok'] } };
  const st = { messages: [m] };
  assert.equal(infoAskFor(st, null, 'raise the Luma invoice'), null);
  assert.equal(infoAskFor(st, null, `here it is ${TT}`), m);
  assert.equal(infoAskFor(st, m, 'he will send it later'), m);
});
test("last month's link is not this month's post (Luma x Lindsay), and a deal with no link asks for it (Fotor x Duncan)", () => {
  const ask = A.codeAsk(A.entries([line('2026-12-17', 'brand ("Upendra Singh" <u@n.co>)', 'Once the Reel is live, generate and share your Instagram Partnership Ad Code.')]));
  const luma = { ...deal, brand: 'Luma AI', platforms: ['Instagram'], deliverables: '1 Instagram Reel', linksSent: '2026-11-28', postedLinks: 'Reel: https://www.instagram.com/reel/DgQ0EeRoC1k/' };
  const miss = A.missingFor(luma, ask);
  assert.deepEqual([miss.old, miss.links, miss.codes], [true, ['Instagram'], ['Instagram']]);
  assert.match(A.forwardText(luma, miss, 'x'), /once your Luma AI video is up/);
  // asked after the links went out, about the same video: only the code is missing
  const same = A.codeAsk(A.entries([line('2026-12-17', 'brand ("x" <x@x.co>)', 'Could you please send the Instagram ad code?')]));
  assert.deepEqual(A.missingFor(luma, same).links, []);
  assert.deepEqual(A.missingFor({ ...deal, postedLinks: 'https://drive.google.com/file/d/1/view' }, same).links, ['Instagram', 'TikTok', 'YouTube', 'Facebook']);
});
test("a queued ask keeps the creator's link and the codes it wants when the chat is saved", async () => {
  const { keepMessage } = await import('../lib/chats.js');
  const m = keepMessage({ role: 'assistant', content: 'x', meta: 'pending-ask', infoAsk: { dealId: 'd', brand: 'Luma AI', forward: 'Hi Lindsay, https://x.co/codes.html?d=1&k=2', codes: ['Instagram'] } });
  assert.match(m.infoAsk.forward, /codes\.html/);
  assert.deepEqual(m.infoAsk.codes, ['Instagram']);
  assert.equal(A.isCodesAsk({ content: 'x\nForward the next message to Lindsay.' }), true);
  assert.equal(A.isCodesAsk({ content: 'is asking for: the invoice', infoAsk: {} }), false);
});
