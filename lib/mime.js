// Builds a complete email (RFC 822) so Gmail's API can send it as-is, as a reply in the right thread, with attachments.
import crypto from 'node:crypto';

const encWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);
const wrap76 = (b64) => b64.replace(/.{1,76}/g, (m) => m + '\r\n').trimEnd();
const cleanList = (s) => String(s || '').split(/[,;]/).map((x) => x.trim()).filter((x) => /@/.test(x)).join(', ');

export function buildMime({ to, cc, subject, text, html, inReplyTo, references = [], attachment, from }) {
  // A Message-ID saved without its <> (Notion can drop them) still threads: put them back
  const angle = (x) => { const v = String(x || '').trim(); return /^[^<>\s]+@[^<>\s]+$/.test(v) ? `<${v}>` : v; };
  inReplyTo = inReplyTo ? angle(inReplyTo) : inReplyTo;
  references = (references || []).map(angle);
  const mixed = 'mixed_' + crypto.randomBytes(8).toString('hex');
  const alt = 'alt_' + crypto.randomBytes(8).toString('hex');
  const headers = [
    // Gmail (n8n) fills these in itself; a creator inbox sent over SMTP needs them in the message
    ...(from ? [`From: ${from}`, `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomBytes(12).toString('hex')}@${String(from).match(/@([\w.-]+)/)?.[1] || 'noocap.local'}>`] : []),
    `To: ${cleanList(to)}`,
    ...(cleanList(cc) ? [`Cc: ${cleanList(cc)}`] : []),
    `Subject: ${encWord(subject || '')}`,
    'MIME-Version: 1.0',
    // References lists earlier messages of the conversation too, so every copied inbox (e.g. Chris's, when the
    // brand wrote only to noocapcollab) files the email in the same thread instead of starting a new one
    ...(inReplyTo ? [`In-Reply-To: ${inReplyTo}`, `References: ${[...new Set([...references, inReplyTo].map((x) => String(x || '').trim()).filter((x) => /^<[^<>\s]+@[^<>\s]+>$/.test(x)))].slice(-20).join(' ')}`] : []),
    `Content-Type: multipart/mixed; boundary="${mixed}"`,
  ];
  const parts = [
    `--${mixed}`,
    `Content-Type: multipart/alternative; boundary="${alt}"`,
    '',
    `--${alt}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(Buffer.from(text || '', 'utf8').toString('base64')),
    `--${alt}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(Buffer.from(html || '', 'utf8').toString('base64')),
    `--${alt}--`,
  ];
  // One file or several (the scripts of every card of a deal that reached Script Approval together, Nov 16)
  for (const att of (Array.isArray(attachment) ? attachment : [attachment]).filter((a) => a?.data)) {
    const attachment = att;
    const name = String(attachment.filename || 'attachment').replace(/"/g, '');
    parts.push(
      `--${mixed}`,
      `Content-Type: ${attachment.mimeType || 'application/octet-stream'}; name="${name}"`,
      `Content-Disposition: attachment; filename="${name}"`,
      'Content-Transfer-Encoding: base64',
      '',
      wrap76(attachment.data),
    );
  }
  parts.push(`--${mixed}--`, '');
  const raw = headers.join('\r\n') + '\r\n\r\n' + parts.join('\r\n');
  return Buffer.from(raw, 'utf8').toString('base64url');
}

// A mail server's bounce notice (Gmail files it in the deal's thread) must never become the subject the PM replies under
// (HoneyBook x Chris, Dec 7: replies went out as "Re: Delivery Status Notification (Failure)")
export const isBounceSubject = (s) => /delivery status notification|undeliverable|undelivered mail|mail delivery (failed|failure|subsystem)|returned mail|failure notice|delivery (has )?failed|could not be delivered/i.test(String(s || ''));
export const threadSubject = (s) => String(s || '').replace(/^\s*((re|fwd?|fw)\s*:\s*)+/i, '').trim();
