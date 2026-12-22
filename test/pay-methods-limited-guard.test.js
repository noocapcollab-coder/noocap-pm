import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, limitedPayMethods, ignoresPayLimit } from '../lib/outbox.js';

// Bug hunter, Dec 22 (rule 115): Dreamina x Chris. Jenny can only pay by PayPal or Wise; the invoice draft said Chris
// doesn't take PayPal and gave bank details. Only the second reader caught it.
const jenny = 'Hi Chris\'s Team,\nThanks for the invoice. We can only process payments via PayPal or Wise, would PayPal work for you?\nBest, Jenny\n\nOn Mon, Dec 21, 2026 Chris\'s Team wrote:\n> Please find the invoice attached. Bank transfer details below.';

test('bank details sent to a brand that can only pay by PayPal or Wise are held (rule 115)', () => {
  const draft = 'Hi Jenny,\n\nChris does not accept PayPal, so please pay by bank transfer:\nAccount number: 123456789\nRouting number: 026073150\n\nBest,\nChris\'s Team';
  const { issues } = checkDraft({ body: draft, creator: 'Chris', brandText: jenny });
  assert.ok(issues.some((i) => /rule 115/.test(i)), issues.join(' | '));
  assert.match(ignoresPayLimit('Here are our bank details: Account number: 1234', jenny), /bank transfer details/);
});

test('the methods come from the newest message, and a plain invoice email elsewhere is left alone', () => {
  assert.deepEqual(limitedPayMethods(jenny), ['paypal', 'wise']);
  assert.deepEqual(limitedPayMethods('Thanks, we will pay by Friday.\n\nOn Mon wrote:\n> we can only pay via PayPal'), []);
  assert.equal(ignoresPayLimit('Our PayPal is payments@example.com.', jenny), '');
  const { issues } = checkDraft({ body: 'Hi Jenny,\n\nPlease find our bank details: Account number: 1234\n\nBest,\nChris\'s Team', creator: 'Chris', brandText: 'Thanks for the invoice, could you share the payment details?' });
  assert.ok(!issues.some((i) => /rule 115/.test(i)));
});
