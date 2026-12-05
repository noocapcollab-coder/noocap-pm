import test from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATE_KEYS } from '../lib/replytemplates.js';

// Harsh, Dec 6 (Framia Pro x Duncan): "terms noted, taking it to the brand team, brief and contract to follow"
test('client_review_ack exists', () => assert.ok(TEMPLATE_KEYS.includes('client_review_ack')));
