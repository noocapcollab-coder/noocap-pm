// Bug hunter Dec 12 (Runway AI x Chris BD-87): the October Runway deal sits at Invoiced on the same Gmail thread as the
// November campaign deal, so threadSays answered "another deal on this thread (Runway AI) is already at Invoiced" for
// every follow-up and the script sent on Nov 20 was never chased (Natalie's Dec 7 "concept is still with the client").
import test from 'node:test';
import assert from 'node:assert/strict';
import { threadSiblingAhead } from '../lib/heartbeat.js';

const nov = { id: 'nov', brand: 'Runway AI', stage: 'Script Sent', threadId: '1a10b62317ed0bf2', created: '2026-11-17T09:10:01.000Z' };

test('an earlier, invoiced campaign on the same thread does not block the new deal follow-up', () => {
  const oct = { id: 'oct', brand: 'Runway AI', stage: 'Invoiced', threadId: '1a10b62317ed0bf2', created: '2026-10-05T09:27:40.000Z' };
  assert.equal(threadSiblingAhead(nov, [oct]), null);
  assert.equal(threadSiblingAhead(nov, [{ ...oct, stage: 'Posted' }]), null);
  assert.equal(threadSiblingAhead(nov, [{ ...oct, stage: 'Paid' }]), null);
});

test('a sibling row for the same campaign that is further along still holds the nudge (Riverflow / Sourceful)', () => {
  const twin = { id: 'twin', brand: 'Sourceful', stage: 'Submitted', threadId: nov.threadId, created: '2026-11-18T10:00:00.000Z' };
  assert.equal(threadSiblingAhead(nov, [twin])?.id, 'twin');
  // a newer row that already reached Posted is the same campaign moving on, not an old one
  assert.equal(threadSiblingAhead(nov, [{ ...twin, stage: 'Posted' }])?.id, 'twin');
  // no creation dates: behaves as before
  assert.equal(threadSiblingAhead({ ...nov, created: undefined }, [{ ...twin, stage: 'Invoiced', created: undefined }])?.id, 'twin');
});

test('a sibling behind or level with the deal never blocks it', () => {
  assert.equal(threadSiblingAhead(nov, [{ id: 'x', stage: 'Brief Received', created: '2026-11-18T00:00:00Z' }]), null);
  assert.equal(threadSiblingAhead(nov, [{ id: 'y', stage: 'Script Sent', created: '2026-11-18T00:00:00Z' }]), null);
});
