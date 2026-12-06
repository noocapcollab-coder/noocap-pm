// The last check every brand email passes before it leaves (Harsh, Nov 10: "fix all of those bugs at once").
// Each rule here is a mistake that reached a brand at least once. What can be put right safely is put right; what can't
// holds the email with the reason, and it is never sent half-right.
//   thread   a reply lands in the deal's own Gmail thread, replying to the brand's latest email (Bluehost × Chris,
//            Nov 2 and 9: two follow-ups started their own thread under a made-up subject)
//   subject  a reply keeps the thread's subject ("Re: <their subject>")
//   cc       everyone on the brand's thread stays copied in (the creator's inbox was dropped on Bluehost)
//   body     no HTML tags or markdown as text (ElevenLabs, CapCut, Gamut, Nov 9-10: "<br />" in the email), no
//            placeholders, no empty email
const OK_NEW_THREAD = new Set(['Quote', 'Counter', 'Close deal', 'Rate hold', 'Decline', 'Lead follow-up']); // lead emails thread through the lead
const hex = (s) => /^[0-9a-f]{10,}$/i.test(String(s || ''));
const addrs = (s) => (String(s || '').match(/[\w.+'-]+@[\w-]+(?:\.[\w-]+)+/g) || []).map((a) => a.toLowerCase());
const baseSubject = (s) => String(s || '').replace(/^\s*((re|fw|fwd)\s*:\s*)+/i, '').trim();
const PLACEHOLDER = /\{\{(?!invoice_link\}\})[^}]*\}\}|\[(?:name|brand|creator|link|date|insert[^\]]*|your [^\]]*)\]|<\s*unknown\s*>|\b(?:undefined|NaN)\b|\bTBD\b|\bXX+\b|lorem ipsum/i;

const AUTO_KINDS = new Set(['Script', 'Follow-up', 'Tool access', 'Draft video']);
const IDENTITY_LINE = /^\s*(?:business|legal|company|registered|full legal)\s+(?:name|address|entity)\s*:|^\s*(?:tax\s*id|ein|vat(?:\s*(?:id|number))?)\s*:/im;
const FAKE_IDENTITY = /\b\d{2,4}\s+(?:main|maple|elm|oak|pine|fake|example|sample)\s+(?:st|street|ave|avenue|road|rd|lane|ln|blvd)\b|\b(?:john|jane)\s+doe\b|@(?:example|noocap)\.com\b/i;

export function cleanBody(body) {
  return String(body || '')
    .replace(/\\n/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<\/?(p|div|span|b|strong|i|em|u)(\s[^>]*)?>/gi, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, (m, label, url) => (label.trim() === url ? url : `${label}: ${url}`))
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// A link never has a full stop, comma or bracket straight after it, in any version of the email: some mail apps
// (Readdy's, Nov 9-11; ElevenLabs's) make the full stop part of the link and the brand gets a 404. A link that ends a
// sentence goes on its own line and the sentence after it starts a new paragraph; a comma or colon after a link is dropped.
export function linksAlone(text) {
  return String(text || '').replace(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]'])([.,;:!?)\]']+)(?=\s|$)/g, (m, url, punct) => (/[.!?]/.test(punct) ? `${url}\n\n` : url))
    .replace(/([^\n])[ \t]+(https?:\/\/\S+)\n\n/g, (m, c, url) => `${c}${/[:]/.test(c) ? '' : ':'}\n\n${url}\n\n`)
    .replace(/\n\n[ \t]+/g, '\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

// d: the draft (kind, to, cc, subject, body, replyTo, threadId, leadId, sendFrom); deal: its deal (threadId, messageRfc,
// threadCc, threadSubject) or null. Returns the corrected draft, what was corrected, and why it must wait (if it must).
export function preflight(d, deal, { ownAddress = '', cleanCc = (cc) => cc } = {}) {
  const out = { ...d };
  const fixed = [];
  const hold = [];
  const isLead = !!d.leadId || OK_NEW_THREAD.has(d.kind);

  if (deal && !isLead) {
    // Thread: the deal's own thread and the brand's latest email win over whatever the draft was made with. A Reply
    // answers one particular email (it can sit in a second thread the brand started), so it keeps its own
    const answersOne = ['Reply', 'Other'].includes(d.kind) && !!d.replyTo;
    if (!answersOne && hex(deal.threadId) && hex(out.threadId) && out.threadId !== deal.threadId) { fixed.push(`moved into the deal's thread (was ${out.threadId})`); out.threadId = deal.threadId; if (deal.messageRfc) out.replyTo = deal.messageRfc; }
    if (!out.threadId && hex(deal.threadId)) { out.threadId = deal.threadId; fixed.push("put in the deal's thread"); }
    if (!out.replyTo && deal.messageRfc) { out.replyTo = deal.messageRfc; fixed.push("replying to the brand's latest email"); }
    if (!out.replyTo && !hex(out.threadId)) hold.push("the deal has no email thread from the brand to reply in, so this would start a new email under a new subject. Link the deal to the brand's email first");
    // Subject: a reply keeps the thread's subject
    const want = baseSubject(deal.threadSubject);
    if (want && !answersOne && (out.replyTo || hex(out.threadId)) && baseSubject(out.subject).toLowerCase() !== want.toLowerCase()) { fixed.push(`subject set to the thread's ("Re: ${want}")`); out.subject = `Re: ${want}`; }
    // CC: everyone on the brand's thread stays copied in
    const have = new Set([...addrs(out.to), ...addrs(out.cc), ...addrs(ownAddress)]);
    const add = addrs(deal.threadCc).filter((a) => !have.has(a) && !/^noocapcollab@/i.test(a));
    if (add.length) {
      // the same filter as when the draft was made: the sending inbox and other creators' inboxes never get copied
      const before = new Set(addrs(out.cc));
      out.cc = cleanCc([String(out.cc || '').trim(), ...add].filter(Boolean).join(', '), out.to, out.sendFrom, deal.creator);
      const added = addrs(out.cc).filter((a) => !before.has(a));
      if (added.length) fixed.push(`copied in ${added.join(', ')} from the thread`);
    }
  }

  // Subject: never empty. Bug hunter Dec 6: two replies written by hand straight into PM OUTBOX (HoneyBook x Chris to
  // Dori at 09:22 UTC, Zeely x Duncan to Victoria at 08:25 UTC) had no Subject and no Deal, so nothing above could fill
  // it and both went to the brand with an empty "Subject:" line, which splits the brand's thread in their inbox. The
  // deal's thread subject fills it when there is one (a Reply that answers one email skipped the fix above); otherwise
  // the email waits with the reason
  if (!baseSubject(out.subject)) {
    const want = baseSubject(deal?.threadSubject);
    if (want) { out.subject = `Re: ${want}`; fixed.push(`subject set to the thread's ("Re: ${want}")`); }
    else hold.push("it has no subject. A reply needs the brand thread's subject (\"Re: <their subject>\"): fill in Subject or link the draft to its deal");
  }

  // Body: plain text only, nothing left to fill in, never empty
  let clean = linksAlone(cleanBody(out.body));
  // A greeting made from an email address ("Hi williamm,", "Hi Creator,") reads like a mail merge
  clean = clean.replace(/^(Hi|Hello|Hey|Dear)\s+(creator|team member|user|customer|partner)\s*,/i, '$1 there,')
    .replace(/^(Hi|Hello|Hey|Dear)\s+(?!there\b|team\b|all\b)([a-z])([a-z]+)\s*,/, (m, h, a, b) => `${h} ${a.toUpperCase()}${b},`);
  if (clean !== String(out.body || '').trim()) fixed.push('HTML or markdown removed from the text');
  out.body = clean;
  const ph = clean.match(PLACEHOLDER);
  if (ph) hold.push(`it still has "${ph[0]}" in it`);
  if (clean.replace(/\s+/g, ' ').length < 25) hold.push('the email is empty or nearly empty');
  // Topview AI x Lindsay, Nov 21: the auto-sent script email answered Su Wern's "details for the agreement" with
  // made-up ones ("Lindsay Creative LLC", "Lindsay Smith", "123 Maple Street", "lindsay@noocap.com"). A creator's legal
  // or business details only ever come from Harsh, so an email that sends itself never carries them, and a sample-looking
  // address or name never leaves in any email
  if (FAKE_IDENTITY.test(clean)) hold.push('it has a made-up looking name or address in it (only Harsh gives a creator\'s details)');
  else if (AUTO_KINDS.has(d.kind) && IDENTITY_LINE.test(clean)) hold.push(`this ${d.kind} email carries legal or business details for the creator, which only Harsh gives: ask him and send them in their own reply`);
  return { draft: out, fixed, hold };
}
