// Bug hunter Dec 7: emergent-tool-access-asked-before-nov16 was scored BROKEN after 108264f9 because the test bank asked
// the AI writer for a Tool access email. Production only ever sends the fixed template (askToolAccess) and skips it when
// our earlier email in the thread already asked for access on noocaptools@gmail.com, so the bank must do the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heartbeatSkip } from '../lib/testbank.js';

const history = "📨 2026-08-06 · us (NOOCAP) · Re: Emergent X thechriscordero Paid Collab!\nHi Naman,\n\nPlease grant access to the following email address: noocaptools@gmail.com\n\n📨 2026-08-06 · brand (Naman Khandelwal <naman@emergent.sh>) · Re: Emergent X thechriscordero Paid Collab!\nyes added";
const emergent = {
  email: { from: 'Karan Varyani <karan.v@emergent.sh>', text: 'Hello Team,\nScript looks good to proceed with production. Please share the video draft with us once it is ready.\n\nBest regards,\nKaran Varyani' },
  deal: { brand: 'Emergent', creator: 'Chris', history },
  expect: { kind: 'Tool access' },
};

test('Test bank: a Tool access case is skipped when our earlier email already asked for access (production gate)', () => {
  assert.match(heartbeatSkip(emergent), /accessAlreadyAsked/);
});
test('Test bank: a Tool access case is skipped when the brand already shared an account', () => {
  assert.match(heartbeatSkip({ ...emergent, deal: { brand: 'Manyfast', creator: 'Chris', memory: 'Brand shared a trial account with us on Nov 12' } }), /brandGaveAccount/);
});
test('Test bank: a first tool-access ask with no earlier round is still scored', () => {
  assert.equal(heartbeatSkip({ ...emergent, deal: { brand: 'Emergent', creator: 'Chris' } }), '');
});
