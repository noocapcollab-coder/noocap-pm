import test from 'node:test';
import assert from 'node:assert/strict';
import { postedSectionLinks } from '../lib/invoicing.js';

test('live links written under the card\'s "Posted" heading are found (SpeakOn AI x Chris, Dec 22)', () => {
  const rt = (s, href) => [{ plain_text: s, href: href || null }];
  const blocks = [
    { type: 'heading_2', heading_2: { rich_text: rt('Approved script') } },
    { type: 'paragraph', paragraph: { rich_text: rt('https://www.youtube.com/watch?v=old') } },
    { type: 'heading_2', heading_2: { rich_text: rt('Posted (Dec 18, 2026, 3:41 AM IST)') } },
    { type: 'paragraph', paragraph: { rich_text: [...rt('TikTok: '), ...rt('https://www.tiktok.com/@thechriscordero/video/1', 'https://www.tiktok.com/@thechriscordero/video/1')] } },
    { type: 'paragraph', paragraph: { rich_text: rt('YouTube: https://www.youtube.com/watch?v=-jS--UhpXes') } },
  ];
  assert.deepEqual(postedSectionLinks(blocks), ['https://www.tiktok.com/@thechriscordero/video/1', 'https://www.youtube.com/watch?v=-jS--UhpXes']);
});
