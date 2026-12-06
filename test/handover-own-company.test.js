import test from 'node:test';
import assert from 'node:assert/strict';
import { isOwnCompany, isHandover } from '../lib/inbox.js';

// Harsh, Dec 6: Valeri's team (collab@valchy.ai) handed Tripo over; "Valchy AI" was read as the brand
test('the creators own companies are never a brand', () => {
  for (const b of ['Valchy AI', 'Valchy', 'BuildRoom', 'CORD Creations', 'Ninja AI Tools', 'Automate AI Consulting']) assert.equal(isOwnCompany(b), true, b);
  for (const b of ['Tripo', 'Tripo 3D', 'CodeRabbit', '']) assert.equal(isOwnCompany(b), false, b);
});
test('the Valchy loop-in reads as a handover once the brand is right', () => {
  const email = { from: 'Valchy AI Collabs <collab@valchy.ai>', to: 'collab@creativault.vip', cc: 'noocapcollab@gmail.com', text: "I'm adding noocapcollab@gmail.com to the thread to take it over from here. You can send over the contract to them and we can move forward." };
  assert.equal(isHandover(email, { brand: 'Tripo', from_role: 'creator' }), true);
});
