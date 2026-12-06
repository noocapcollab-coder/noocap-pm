import test from 'node:test';
import assert from 'node:assert/strict';
import { sendsTrackingLink } from '../lib/inbox.js';
import { TEMPLATE_KEYS } from '../lib/replytemplates.js';

// Harsh, Dec 6 (HoneyBook x Chris): the UTM email got a WhatsApp ask to Harsh instead of a reply
test('a brand sending the tracking link and asking for the live link is recognised', () => {
  const dori = "Hi Chris,\n\nSorry for the delay with this, here is your UTM - https://myco.com/myco-invites?utm_source=myco&utm_medium=referral&utm_campaign=chris\n\nPlease send us the link once your live.\n\nAs a reminder, please send a collab request to MyCo (not Honeybook's IG).\n\nLooking forward to seeing your video live!";
  assert.ok(sendsTrackingLink(dori));
  assert.ok(sendsTrackingLink('Here is your promo code: CHRIS20. Please share the link when it is posted.'));
  assert.ok(!sendsTrackingLink('Here is your UTM: https://x.com/?utm_source=a. When can you go live? Please send the link once live.'));
  assert.ok(!sendsTrackingLink('Please send us the link once you are live.'));
  assert.ok(!sendsTrackingLink('Here is your UTM: https://x.com/?utm_source=a'));
  assert.ok(TEMPLATE_KEYS.includes('tracking_link_ack'));
});
