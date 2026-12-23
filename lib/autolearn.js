// The WhatsApp PM learns on its own (Harsh, Dec 23: "the way your memory knows what I'm talking about in any new
// chat, that's how I want to train my WhatsApp chat"). After every exchange a short second pass reads what the person
// said and files the lasting facts, rules, preferences and corrections into PM MEMORY, without being told "remember".
// Only what the person said counts: never the PM's own answer, today's numbers or statuses, or guesses.
import { claude } from './claude.js';
import { runTool, loadMemory } from './tools.js';

const MODEL = process.env.PM_MODEL_SMART || 'claude-sonnet-5';
const SAVE_TOOL = {
  name: 'file_memories',
  description: 'File what is worth keeping from this exchange. Empty list when nothing is.',
  input_schema: { type: 'object', properties: { memories: { type: 'array', maxItems: 3, items: { type: 'object', properties: {
    note: { type: 'string', description: 'One clear self-contained sentence, as true next month as today' },
    category: { type: 'string', enum: ['Rule', 'Fact', 'Preference', 'Correction', 'Person', 'Money'] },
    replaces: { type: 'string', description: 'Memory id this one makes outdated, if any (e.g. MEM-12)' },
  }, required: ['note', 'category'] } } }, required: ['memories'] },
};

const RULES = `You keep the long-term memory of the NOOCAP PM, the WhatsApp assistant of NOOCAP Media (an AI content agency).
Read the latest exchange and file only what the PERSON (Harsh or Pratham) said that will still matter in a month:
facts about the agency (who handles what, a creator's or brand's standing arrangement, rates, contacts, tools),
rules and preferences for how the PM should work or answer, and corrections of a mistake the PM made.
Never file: the PM's own words or conclusions, one-off questions, today's figures, statuses or dates that live in Notion,
greetings, or anything the PM MEMORY list already says. Prefer filing nothing over filing something weak.
If something replaces an existing memory, set replaces to its id.`;

// Pure: is the exchange worth a learning pass at all (skips "hi", "ok", lone links and button taps)?
export function worthLearning(text) {
  const t = String(text || '').trim();
  if (t.length < 12) return false;
  if (/^https?:\/\/\S+$/.test(t)) return false;
  return /[a-z]{3,}.*\s.*[a-z]{3,}/i.test(t);
}

export async function learnFrom({ said, reply = '', earlier = '', channel = 'whatsapp' } = {}) {
  if (!worthLearning(said)) return { filed: [] };
  const mem = await loadMemory().catch(() => []);
  const list = mem.map((m) => `${m.id}: ${m.note}`).join('\n').slice(0, 12000);
  const json = await claude({
    _job: 'chat-learn', model: MODEL, max_tokens: 600,
    system: RULES, tools: [SAVE_TOOL], tool_choice: { type: 'tool', name: 'file_memories' },
    messages: [{ role: 'user', content: `PM MEMORY now:\n${list || '(empty)'}\n\nEarlier in the chat:\n${String(earlier).slice(-2500)}\n\nThe person said:\n${String(said).slice(0, 3000)}\n\nThe PM answered:\n${String(reply).slice(0, 1500)}` }],
  });
  const use = (json.content || []).find((c) => c.type === 'tool_use');
  const filed = [];
  for (const m of (use?.input?.memories || []).slice(0, 3)) {
    if (!m?.note) continue;
    if (m.replaces) await runTool('forget', { memory_id: m.replaces }, { channel });
    const r = await runTool('remember', { note: m.note, category: m.category }, { channel });
    if (r?.saved) filed.push({ id: r.id, note: m.note });
  }
  return { filed };
}
