import { stamp } from '../lib/billstate.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoSendDue } from '../lib/invoicing.js';

const deal = { stage: 'Posted', postedLinks: 'https://www.instagram.com/reel/DgxBRYYzcCS/', creator: 'Chris' };
test('a posted deal with its link and a final draft sends on its own', () => {
  assert.equal(autoSendDue(deal, [{ part: 'extra', status: 'draft' }]), true);
});
test('no live link, not posted, Brad, upfront or already sent: no auto send', () => {
  assert.equal(autoSendDue({ ...deal, postedLinks: '' }, [{ part: 'extra', status: 'draft' }]), false);
  assert.equal(autoSendDue({ ...deal, stage: 'Invoiced' }, [{ part: 'extra', status: 'draft' }]), false);
  assert.equal(autoSendDue({ ...deal, creator: 'Brad' }, [{ part: 'extra', status: 'draft' }]), false);
  assert.equal(autoSendDue(deal, [{ part: 'upfront', status: 'draft' }]), false);
  assert.equal(autoSendDue(deal, [{ part: 'extra', status: 'sent' }]), false);
});
test('after one failed try Harsh is told once and it waits for him', () => {
  assert.equal(autoSendDue({ ...deal, nextAction: stamp("Posted, but the invoice didn't go on its own: x") }, [{ part: 'extra', status: 'draft' }]), false);
});
