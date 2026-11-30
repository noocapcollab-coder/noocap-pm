// The creators' own email domains: mail from these is the creator's side, never the brand, never a Brand Email or To.
// CREATOR_DOMAINS (Vercel) can add or rename pairs, but the built-in pairs always apply on top of it, so a creator whose
// inbox the env forgot is still recognised. Brad's partnerships@ninjaaitools.com was missing: it became the Brand Email
// on PromoCut and Teamily AI, so follow-ups went To Brad himself and the Teamily reply left out Alyssa who asked
// (system check, Nov 10).
const BUILT_IN = 'buildroom.ai:Duncan,chriscordero.net:Chris,valchy.ai:Valeri,automateaiconsulting.com:Lindsay,ninjaaitools.com:Brad';
export const CREATOR_DOMAINS = [String(process.env.CREATOR_DOMAINS || ''), BUILT_IN].filter(Boolean).join(',');

// NOOCAP's own people writing from personal mailboxes are our side too: never a Brand Email, never To. Harsh answered
// Median.co from harshkoli201@gmail.com (Nov 26-27), his address became the deal's Brand Email and the Nov 30 follow-up
// "update on the mailing address" was addressed To Harsh himself (system check, Nov 30). OUR_PEOPLE (Vercel) can add more.
export const OUR_PEOPLE = [...new Set(['harshkoli201@gmail.com', ...String(process.env.OUR_PEOPLE || '').split(',')].map((a) => a.trim().toLowerCase()).filter(Boolean))];
export const isOurPerson = (a) => { const m = String(a || '').toLowerCase().match(/[\w.+-]+@[\w.-]+\.\w+/g) || []; return m.length > 0 && m.every((x) => OUR_PEOPLE.includes(x)); };
