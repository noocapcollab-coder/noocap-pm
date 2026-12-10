// System check Dec 10: Faved's year-in-review newsletter ("Cheers to a year of creator magic", from creators@faved.com)
// reached Lindsay's inbox and was matched to the Weglot deal by sender address, so the deal said "Waiting on us: Weglot
// wrote ... 2026 Year in Review". A marketing blast from the deal's address is never the brand writing on the deal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bulkMailFor } from '../lib/leads.js';

test('a platform newsletter from the deal contact is not a brand reply (Weglot x Lindsay, Dec 9)', () => {
  const newsletter = { subject: 'Cheers to a year of creator magic 🥂', text: '2026 Year in Review ... Log in to Faved ... Unsubscribe ( https://url8635.faved.com/asm/unsubscribe/?user_id=1 ) © 2026 Faved Ltd.' };
  assert.equal(bulkMailFor(newsletter, 'Weglot'), true);
  // Faved's own notices about this deal name the brand in the subject, so they still count
  const notice = { subject: 'Weglot Paid Sponsorship x Automate AI Consulting - deal-ceqmqr', text: 'Could you please submit the topic? Manage your email preferences: https://www.faved.com/creators/unsubscribe/1' };
  assert.equal(bulkMailFor(notice, 'Weglot'), false);
  // A plain brand email with no unsubscribe line is never bulk mail (Hyper3D, Nov 9)
  assert.equal(bulkMailFor({ subject: 'Re: script', text: 'The script went to spam, can you send it again?' }, 'Hyper3D'), false);
});
