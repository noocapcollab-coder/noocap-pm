// Optional password: only enforced when PM_PASSWORD is set in Vercel.
export function checkAuth(req) {
  const want = process.env.PM_PASSWORD;
  if (!want) return true;
  const got = req.headers['x-pm-key'] || '';
  return got.length === want.length && got === want;
}

// Editors' Trial reels link (Harsh, Dec 15: "give editors access to the Trial Reels dashboard only, not the whole
// Agency HQ"). index.html?ek=<EDITOR_TRIALS_KEY> opens only the Trial reels page and sends the key as x-editor-key.
// Only /api/trials accepts it: every other API still needs PM_PASSWORD, so the key opens nothing else.
export function checkEditorKey(req) {
  const want = process.env.EDITOR_TRIALS_KEY;
  if (!want) return false;
  const got = String(req.headers['x-editor-key'] || '');
  return got.length === want.length && got === want;
}
