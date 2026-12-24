// Each creator's funnel, from the NOOCAP Funnel Playbook (Harsh, Dec 24). worksForThem: what beat their own usual views in their
// last 2-7 weeks of posts (account study, Dec 24); refresh it when their numbers change. The Outliers board tags every pick with the
// creators it suits and the stage it would be: TOF (reach), MOF (leads) or BOF (sales). Edit here when the playbook changes.
export const STAGES = {
  TOF: 'Top of funnel, goal reach. For the broad audience in the niche. Viral remixes of outliers; AI clones are fine. CTA: follow for more. About 60% of videos. Example: "10 free AI tools that replace paid apps", "5 GitHub repos everyone should bookmark".',
  MOF: 'Middle of funnel, goal leads. For the creator\'s ideal buyer only. Real walkthroughs, proof of concept and results, with a comment-the-keyword CTA for a lead magnet. About 30%. Example: "How I set up this GitHub repo to automate my emails. Comment REPO for the guide".',
  BOF: 'Bottom of funnel, goal sales. For people already following. Story sequences, member wins and client interviews, made by the real creator, never the clone. CTA: join the community or book a call. About 10%. Example: "How a member landed their first client with this stack".',
};

export const CREATORS = [
  {
    name: 'Duncan', handle: 'duncanrogoff', offer: 'Claude Code Club (Skool), run with David', position: 'Claude expert, content only about Claude. Voice: builder to builder, result first.',
    TOF: 'Claude use-case remixes from the outlier scraper (AI clone fine). E.g. "7 GitHub repos that make Claude Code way more powerful", "Claude features most people don\'t know exist", "I let Claude Code build my whole website while I slept".',
    MOF: 'Real Claude Code builds with the result shown, keyword CTA. E.g. "I built a client dashboard with Claude Code in 20 minutes. Comment CLAUDE", "My exact Claude Code setup for shipping apps fast", "How to turn one GitHub repo into a paid tool with Claude Code".',
    BOF: 'Weekly story sequence plus Club member wins and short interviews. E.g. "How a Club member shipped his first paid app in two weeks", "Why I started Claude Code Club".',
    worksForThem: 'One specific visual result made with Claude, shown on screen: Vox-style map explainers (113k, 21x his usual), editing video in Claude without restarts (12x), competitor sitemap into a content plan (7x). Business-outcome skills (finds buyers, runs your marketing) pull hundreds of comments. Long lists of commands or skills and his carousels do poorly (0.3-0.7x).',
  },
  {
    name: 'David', handle: 'davidiya.co', offer: 'Claude Code Club (Skool), run with Duncan', position: 'Claude for people who don\'t code. Voice: friendly, beginner first.',
    TOF: 'Reels with Higgsfield covers, also posted to TikTok. E.g. "Claude can now do this, and nobody noticed", "Things I\'d never do without Claude anymore", "I gave Claude my whole workday, here\'s what it handled".',
    MOF: 'Claude builds for beginners with a keyword CTA. E.g. "Build your first app with Claude Code even if you\'ve never coded. Comment BUILD", "My Claude prompt for planning a whole project in 5 minutes", "Claude Code projects you can finish this weekend".',
    BOF: 'David\'s own story and member wins. E.g. "Why Duncan and I started Claude Code Club together", "A Club member\'s first project, start to finish".',
    worksForThem: 'Free open-source replacements for paid tools with a keyword CTA (484k, 194x his usual, 6,000+ comments) and wow builds a beginner can picture: text prompt to 3D-printable object (319k, 128x), one command to an animated explainer (19x), Claude gets its own phone number (15x). Insider news and multi-agent setups do poorly (0.2-0.5x).',
  },
  {
    name: 'Lindsay', handle: 'lindsay.ai', offer: 'AI Money Hub (Skool)', position: 'Making your first income with AI. Voice: warm and encouraging about first income.',
    TOF: 'Viral AI income remixes in reels. E.g. "5 free AI tools that can make you money this week", "AI side hustles nobody is talking about yet", "I asked ChatGPT to make me $100 in a day".',
    MOF: 'Daily 7 PM carousels as step-by-step income playbooks with a keyword CTA. E.g. "The 7-step system to land your first AI freelance client. Comment HUB", "How to price your first AI service", "The free AI tool stack I use to run a one-person business".',
    BOF: 'Broadcast-channel story sequences and member wins. E.g. "A Hub member made her first $300 online", "How I got started making money with AI".',
    worksForThem: 'Learning paths and Claude tricks: 5 AI certifications from zero code to agents (13x), Cloudflare cutting MCP tokens (20x), Claude makes animated reels for free (1,126 comments). Big numbered prompt or skill packs make her best carousels (150 prompts for an AI business: 281 comments). Niche business posts (architecture firms, agency systems) do poorly (0.4-1x).',
  },
  {
    name: 'Valeri', handle: 'valeridoesai', offer: 'Hintora (his own AI product)', position: 'Honest founder, personal and behind the scenes. His audience has no connection with him yet, so fewer AI-clone posts and more of his real face and voice.',
    TOF: 'Tool picks told in his own voice. E.g. "3 free AI tools I actually use every day, and the one I quit", "The AI tool I\'d keep paying for even if it doubled in price", "Stop using ChatGPT for this, use these free tools instead".',
    MOF: 'Hintora screen walkthroughs that solve one clear problem. E.g. "Watch me fix [one real problem] with Hintora in 60 seconds", "How I use Hintora in my own workflow", "Hintora vs doing it by hand: same task, timed".',
    BOF: 'His own story with Hintora and early user results. E.g. "Why I built Hintora", "Building Hintora in public: this week\'s numbers".',
    worksForThem: "Big AI news with a surprising number, told in 25-35 seconds: China's free Claude Code alternative (74k, 25x his usual), Cloudflare cutting 1.17M tokens to about 1,000 (11x). Hintora product posts (0.4-0.8x) and long plugin lists do poorly, so Hintora should appear as the fix to one problem, not as the topic.",
  },
  {
    name: 'Suleiman', handle: null, offer: 'AI Business Hub (Skool)', position: 'AI for business owners and people starting an AI business. Voice: practical business talk, results in money and time.',
    TOF: 'Outlier remixes with his blue pixel covers. E.g. "5 GitHub repos that can run parts of your business for free", "AI tools every small business owner should be using", "This AI setup does the work of a full-time assistant".',
    MOF: 'AI business builds for his ideal buyer with a keyword CTA. E.g. "I automated lead follow-ups for a local business with AI. Comment BUSINESS", "How to sell your first AI automation to a local business", "My AI receptionist setup, step by step".',
    BOF: 'Member wins and his own story. E.g. "How a Hub member signed his first AI automation client", "How I started my AI business".',
  },
  {
    name: 'Chris', handle: 'thechriscordero', offer: 'none yet (email list for now)', position: 'Tool tester: "I tried it so you don\'t have to". Viral reach brings his brand deals.',
    TOF: 'The viral tool remixes that bring brand deals. E.g. "10 free AI websites nobody is talking about", "This AI tool just replaced a $50 a month app", "AI tools that feel illegal to know about".',
    MOF: 'Lead magnets that capture emails. E.g. "The free AI toolkit I use for every video. Comment KIT", "How I edit a full video with free AI tools", "My AI content workflow, from idea to posted video".',
    BOF: 'Brand campaign results that double as proof for sponsors. E.g. "I tested [brand]\'s tool for 30 days, here are the real results", "Why I only promote tools I\'d use myself".',
    worksForThem: 'AI making something visual: GPT-6.3 Astra builds playable games (3.3x), a short film Claude made in code (3.2x, 517 comments), model vs model face-offs (1.5x). Very steady around 17k views. Sponsored-feeling posts (discount codes, gadgets) do worst (0.8x).',
  },
  {
    name: 'Milo', handle: 'miloteachesai', offer: 'to confirm', position: 'Teaching AI to beginners. Voice: patient teacher, simple explanations. Mostly auto-edited animated reels.',
    TOF: 'Animated reels from the AI LEARNS board. E.g. "ChatGPT settings most people never turn on", "AI tricks that save me an hour every day", "The easiest way to learn AI if you\'re starting from zero".',
    MOF: 'Lead magnets on reels that take off. E.g. "Automate your inbox with AI in 10 minutes. Comment LEARN", "Build your first AI assistant without code", "The prompt template I use for everything".',
    BOF: 'Real Milo on camera or student results. E.g. "How a student saves five hours a week with this", "Why I started teaching AI".',
    worksForThem: 'Small account (about 400 views). Best: one Claude command that makes a 3D animated explainer (4.3x), free GitHub repos that turn Claude Code into an animation studio (3.6x), everyday tech tips (4.6x). Software-saving lists and business tools do poorly (0.3-0.7x).',
  },
];
export const CREATOR_NAMES = CREATORS.map((c) => c.name);

export function funnelBrief() {
  return `Funnel stages:\n${Object.entries(STAGES).map(([k, v]) => `- ${k}: ${v}`).join('\n')}\n\nCreators:\n${CREATORS.map((c) => `## ${c.name}${c.handle ? ` (@${c.handle})` : ''}\nOffer: ${c.offer}. ${c.position}\nTOF: ${c.TOF}\nMOF: ${c.MOF}\nBOF: ${c.BOF}${c.worksForThem ? `\nWhat already works on their own account: ${c.worksForThem}` : ''}`).join('\n\n')}`;
}
