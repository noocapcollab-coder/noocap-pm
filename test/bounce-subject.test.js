import test from 'node:test';
import assert from 'node:assert/strict';
import { isBounceSubject } from '../lib/mime.js';
import { pickThreadSubject } from '../lib/gmailfiles.js';

const msg = (from, subject, at, labels = []) => ({ internalDate: String(at), labelIds: labels, payload: { headers: [{ name: 'From', value: from }, { name: 'Subject', value: subject }] } });
const ours = (f) => /noocapcollab@/.test(f);

test('bounce subjects are recognised', () => {
  assert.ok(isBounceSubject('Delivery Status Notification (Failure)'));
  assert.ok(isBounceSubject('Undeliverable: Re: Collab'));
  assert.ok(!isBounceSubject('HoneyBook x Chris collab'));
});

test('replies use the brand subject, not the bounce', () => {
  const m = [msg('Dori <dori@honeybook.com>', 'Re: HoneyBook x Chris', 1), msg('Mail Delivery Subsystem <mailer-daemon@googlemail.com>', 'Delivery Status Notification (Failure)', 2), msg('NOOCAP <noocapcollab@gmail.com>', 'Re: Delivery Status Notification (Failure)', 3)];
  assert.equal(pickThreadSubject(m, ours), 'HoneyBook x Chris');
});

test('a brand that already replies under the bounce subject keeps it, so the thread is not split', () => {
  const m = [msg('Mail Delivery Subsystem <mailer-daemon@googlemail.com>', 'Delivery Status Notification (Failure)', 1), msg('Dori <dori@honeybook.com>', 'Re: Delivery Status Notification (Failure)', 2)];
  assert.equal(pickThreadSubject(m, ours), 'Delivery Status Notification (Failure)');
});

test('no brand message: newest real subject, else empty', () => {
  assert.equal(pickThreadSubject([msg('NOOCAP <noocapcollab@gmail.com>', 'Polar x Lindsay', 1), msg('mailer-daemon@x.com', 'Delivery Status Notification (Failure)', 2)], ours), 'Polar x Lindsay');
  assert.equal(pickThreadSubject([msg('mailer-daemon@x.com', 'Delivery Status Notification (Failure)', 2)], ours), '');
});
