import test from 'node:test';
import assert from 'node:assert/strict';

// Renoise x Chris, Dec 16 08:49 UTC (afternoon system check): an approval with one line to change when filming, only in
// Chris's inbox, was not read as an approval, so the deal sat at Script Sent and the card stayed on 4.8- Script Changes.
test('an approval with a filming line ("everything else looks great") counts as a script approval', async () => {
  const { scriptOkWithFilmingLine, scriptApprovedIn } = await import('../lib/leads.js');
  const helen = 'Hi Chris, December 28th works well for us! Thanks for updating the script! When you record the final video, could you say "I dragged it into Renoise AI Cutting Room on my laptop" instead of "I dragged it in on my laptop"? That way, we can introduce the product a little earlier. Everything else looks great. Really looking forward to seeing your video! Best, Helen';
  assert.equal(scriptApprovedIn(helen), false);
  assert.equal(scriptOkWithFilmingLine(helen), true);
  // asking for another version back is still script changes
  assert.equal(scriptOkWithFilmingLine('Please fix the hook and send us the revised script. Everything else looks great.'), false);
  assert.equal(scriptOkWithFilmingLine('Change the CTA, everything else looks good, then share it for final approval.'), false);
  // no script named: not this rule
  assert.equal(scriptOkWithFilmingLine('Everything else looks great, thanks!'), false);
  // a question at the end is not an approval
  assert.equal(scriptOkWithFilmingLine('The script is fine and everything else looks good, but can we move the date?'), false);
});
