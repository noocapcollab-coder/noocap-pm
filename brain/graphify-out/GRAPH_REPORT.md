# Graph Report - sources  (2026-12-22)

## Corpus Check
- Large corpus: 790 files · ~182,758 words. Semantic extraction will be expensive (many Claude tokens). Consider running on a subfolder.

## Summary
- 905 nodes · 1050 edges · 63 communities (18 shown, 45 thin omitted)
- Extraction: 90% EXTRACTED · 10% INFERRED · 0% AMBIGUOUS · INFERRED: 100 edges (avg confidence: 0.99)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Lindsay brand deals
- Chris brand deals
- Duncan brand deals
- Brad brand deals
- Valeri brand deals
- Harsh / PM lessons: Deals & data
- NOOCAP Systems — SOP Library / 02 — Video Review & Approval
- AI tool (agents/workflow platform) / Nicole - What Performs
- Anthropic Claude / 7 Claude Connectors Every Marketer Needs
- Emtech / Emtech - What Performs
- House Graphics Catalogue / Chris Graphics Tweaks
- House Style / Chris Style Tweaks
- Newsletter Attribution System / n8n Attribution Workflow
- Kling / EezyCollab
- OneUp / David - What Performs
- Readdy AI / Lindsay x Readdy Deal
- PM lessons: Video & editors / PM Lessons: Payments
- Claude / LINDSAY — DESIGN FILE (Motion Graphics)
- Vizard / AKG Media
- Asana / The Shelf
- Velanir / Botero Labs, Inc.
- Cloudflare CodeMode / MCP is Dead (CodeMode)
- AI Learns / AI Learns - posted scripts
- David Iya / David Iya - posted scripts
- Nicole reels: the playbook / tools/nicole-reels: the Nicole reel pipeline
- Creator OS GitHub Repository / CreatorOS Turns Claude Into Your Creative Director
- Chris - posted scripts / GitHub Repositories
- PM lessons: Briefs & scripts / PM lessons: Emails
- NOOCAP PM / NOOCAP n8n Automations
- Avori x Chris
- Avori x Lindsay
- Dmytro
- Suleiman
- [CLIENT] — Graphics (tweaks on top of the house catalogue)
- [CLIENT] — Style (tweaks on top of the house style)
- Motion Studio House Rules
- House graphics catalogue (all clients)
- House style (all clients)
- Lindsay — Motion graphics brief
- Lindsay — Graphics (tweaks on top of the house catalogue)
- Lindsay — Style (tweaks on top of the house style)
- Nicole — Graphics
- Nicole reels: the playbook (what we learned)
- Nicole — Style (tweaks on top of the house style)
- Lindsay reels — playbook (rules learned from Harsh's feedback)
- Valeri — Graphics (tweaks on top of the house catalogue)
- Valeri — Style (tweaks on top of the house style)
- A brand saying the contract is received and the brief is coming still gets a reply
- A creator's loop-in always gets the take-over reply, even when it carries the brief
- A cut chase goes out on weekends too
- A fixed acknowledgement is a Reply, never a Follow-up
- Never chase a cut the brand hasn't received
- No follow-up while we owe the brand or another email to them is waiting
- Two brand emails minutes apart get one answer, and it follows the newest one
- When the brand says when it will come back, the follow-up waits for that
- PM memory: rules and facts Harsh and Pratham taught the PM
- PM memory
- Turn Any Website Into API for Agents
- Graphify
- n8n automations (NOOCAP)
- Instantly
- Loom
- ManyChat

## God Nodes (most connected - your core abstractions)
1. `Harsh` - 17 edges
2. `Brad (Creator)` - 11 edges
3. `Valeri (Creator)` - 8 edges
4. `Prateek (Editor)` - 8 edges
5. `Lindsay (Creator)` - 6 edges
6. `Prabal (Editor)` - 5 edges
7. `Anthropic Claude` - 4 edges
8. `Unknown Brand` - 3 edges
9. `Newsletter Attribution System` - 3 edges
10. `EezyCollab` - 2 edges

## Surprising Connections (you probably didn't know these)
- `Lindsay` --links to--> `Aderra`  [EXTRACTED]
  creators/lindsay.md → brands/aderra.md
- `Lindsay` --links to--> `AgentHelp.ai`  [EXTRACTED]
  creators/lindsay.md → brands/agenthelp.md
- `Lindsay` --links to--> `Alibaba.com`  [EXTRACTED]
  creators/lindsay.md → brands/alibaba.md
- `Lindsay` --links to--> `ARTOZIS`  [EXTRACTED]
  creators/lindsay.md → brands/artozis.md
- `Lindsay` --links to--> `Asana`  [EXTRACTED]
  creators/lindsay.md → brands/asana.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Tencent Brand Ecosystem** — brands_tencent, brands_tencentdesignmiora [EXTRACTED 0.90]
- **Attribution Technology Stack** — pages_13_newsletter_attribution_n8n, pages_13_newsletter_attribution_railway_postgres, external_kit_beehiiv [EXTRACTED 0.95]
- **Content & Strategy Flow** — pages_04-daily-script-generation, pages_05-lead-magnet-production, pages_06-manychat-dm-funnels, pages_07-carousel-automation, pages_12-creator-account-access-posting [EXTRACTED 1.00]
- **Lindsay's Brand Partnerships** — brands_100kauctionshq, brands_accomplishr, brands_asana [EXTRACTED 1.00]
- **Motion Studio Design System** — editing_claude, editing_house_style, editing_house_graphics [EXTRACTED 1.00]
- **Video Production Flow** — pages_01-video-assignment-editing-flow, pages_02-video-review-approval, pages_03-motion-studio-setup, pages_14-kpi-tracking-dashboard [EXTRACTED 1.00]
- **Claude Design & UI Stack** — scripts_valeri_apple_design, scripts_valeri_unslop [INFERRED 0.80]
- **Creator Editing Playbooks** — editing_nicole_playbook, editing_tools_lindsay_reels_playbook, editing_lindsay-brief [INFERRED 0.80]
- **CapCut Brand Ecosystem** — brands_capcut, brands_capcutvideostudio, agencies_growmaxvalue [INFERRED 0.90]
- **Claude AI Tooling and Workflows** — scripts_lindsay_prompt_pyramid, scripts_lindsay_claude_skills_3d, scripts_lindsay_mcp_is_dead, scripts_lindsay_copy_editing_style, scripts_lindsay_claude_connectors, scripts_lindsay_creator_os [INFERRED 0.90]
- **Follow-up Timing Rules** — lessons_emails_no_follow_up_while_we_owe_the_brand_or_another_email_to_them_is_waiting, lessons_emails_when_the_brand_says_when_it_will_come_back_the_follow_up_waits_for_that, lessons_emails_keep_chasing_until_the_brand_answers_or_pays, lessons_emails_no_follow_up_to_the_brand_while_we_owe_the_next_cut_or_script [INFERRED 0.90]
- **Harsh Escalation Protocol** — lessons_emails_a_reply_never_promises_to_update_correct_or_prepare_a_document_or_code_only_harsh_can_give, lessons_emails_a_brand_asking_why_we_did_something_gets_harshs_answer_never_a_made_up_reason, lessons_emails_ask_harsh_before_drafting_an_answer_to_a_brand_question, lessons_emails_never_tell_a_brand_we_will_sign_their_contract_on_our_own [INFERRED 0.90]
- **Tripo Brand Entities** — brands_tripo, brands_tripostudio, brands_tecdo [INFERRED 0.90]
- **CapCut Campaign Feedback** — feedback_brad_capcut, feedback_lindsay_capcut_3, feedback_lindsay_capcut_1 [INFERRED 1.00]
- **Creator Collaboration Network** — creators_brad, creators_lindsay, creators_chris [INFERRED 1.00]
- **Creator Performance Data** — performance_brad, performance_chris, performance_david, performance_duncan, performance_emtech, performance_lindsay, performance_nicole, performance_valeri [INFERRED 1.00]
- **Prateek Editor Assignments** — feedback_brad_virash_ai, feedback_brad_teamily, feedback_brad_promocut, feedback_brad_buzzy_ai, feedback_lindsay_capcut_3, feedback_lindsay_luma_ai, feedback_lindsay_weglot, feedback_valeri_kooko_ai [INFERRED 1.00]
- **PM Operational Rulebook** — lessons_payments, lessons_video-editors, lessons_whatsapp [INFERRED 1.00]
- **Project Management Workflow Rules** — lessons_briefs-scripts, lessons_emails [INFERRED 1.00]
- **Script and Video Production** — scripts_ai-learns, scripts_david-iya, scripts_duncan [INFERRED 1.00]
- **Upfluence Platform Usage** — brands_upfluence, brands_zeropulp, creators_duncan [INFERRED 1.00]

## Communities (63 total, 45 thin omitted)

### Community 0 - "Lindsay brand deals"
Cohesion: 0.01
Nodes (338): 100k Auctions HQ, 3D model app (from text/images), AI-3D online generator, AI 3D Platform, 3D printer brand (name not specified), 3D printer brand, Aakash (representing an unnamed brand), Aakash (+330 more)

### Community 1 - "Chris brand deals"
Cohesion: 0.01
Nodes (330): AI 3D creation platform (brand name undisclosed), AI 3D creation platform, ACASIS, Aderra, Aeocky, Agency 313, AgentHelp.ai, Aheadfour / AI video app (+322 more)

### Community 2 - "Duncan brand deals"
Cohesion: 0.07
Nodes (36): Katlas Media, Viral Nation, ViralVibe LLC, NJ Agency, Avori, ChatGPT, Dreamina, Emergent (+28 more)

### Community 3 - "Brad brand deals"
Cohesion: 0.10
Nodes (34): Creator.co, Faved, GrowMaxValue, Bluehost, Buzzy AI, CapCut, GeeLark, Luma AI (+26 more)

### Community 4 - "Valeri brand deals"
Cohesion: 0.09
Nodes (28): Kudos Narratives, Partnerly, ElevenLabs, Higgsfield, Holo AI, JEEVMEDIA, Kimi, KooKo AI (+20 more)

### Community 5 - "Harsh / PM lessons: Deals & data"
Cohesion: 0.11
Nodes (18): Harsh, PM lessons: Deals & data, A brand asking us to sign an agreement always gets the fixed contract reply, A brand asking why we did something gets Harsh's answer, never a made-up reason, A brand chasing a promised posting gets a time from Harsh, never 'today' or 'finishing touches', A follow-up never concedes a disputed term on our behalf, A price quoted on one deal never goes into another brand's email, A reply never promises to update, correct or prepare a document or code only Harsh can give (+10 more)

### Community 6 - "NOOCAP Systems — SOP Library / 02 — Video Review & Approval"
Cohesion: 0.17
Nodes (18): Brand Deals Pipeline, EDIT TRACKER, 01 — Video Assignment & Editing Flow, 02 — Video Review & Approval, 03 — Motion Studio Setup, 04 — Daily Script Generation, 05 — Lead Magnet Production, 06 — ManyChat DM Funnels (+10 more)

### Community 7 - "AI tool (agents/workflow platform) / Nicole - What Performs"
Cohesion: 0.29
Nodes (7): Aries, Bison, Ready, AI tool (agents/workflow platform), Nicole, Lindsay - What Performs, Nicole - What Performs

### Community 8 - "Anthropic Claude / 7 Claude Connectors Every Marketer Needs"
Cohesion: 0.40
Nodes (5): Anthropic Claude, 7 Claude Connectors Every Marketer Needs, 7 Claude Skills Turn 1 Sentence Into 3D Animations, Copy Anyone's Editing Style, Anthropic's 4-Step Prompt Pyramid Framework

### Community 9 - "Emtech / Emtech - What Performs"
Cohesion: 0.40
Nodes (5): Instantly.ai, Microsoft, Polsia, Emtech, Emtech - What Performs

### Community 10 - "House Graphics Catalogue / Chris Graphics Tweaks"
Cohesion: 0.40
Nodes (5): Chris Graphics Tweaks, House Graphics Catalogue, Lindsay Graphics Tweaks, Nicole Graphics Tweaks, Valeri Graphics Tweaks

### Community 11 - "House Style / Chris Style Tweaks"
Cohesion: 0.40
Nodes (5): Chris Style Tweaks, House Style, Lindsay Style Tweaks, Nicole Style Tweaks, Valeri Style Tweaks

### Community 12 - "Newsletter Attribution System / n8n Attribution Workflow"
Cohesion: 0.40
Nodes (5): Kit/beehiiv Newsletter, Skool Community, n8n Attribution Workflow, Railway Postgres Database, Newsletter Attribution System

### Community 13 - "Kling / EezyCollab"
Cohesion: 0.67
Nodes (3): EezyCollab, Kling, Manus AI

### Community 14 - "OneUp / David - What Performs"
Cohesion: 0.67
Nodes (3): OneUp, David, David - What Performs

### Community 15 - "Readdy AI / Lindsay x Readdy Deal"
Cohesion: 0.67
Nodes (3): Readdy AI, Harper Collins, Lindsay x Readdy Deal

### Community 16 - "PM lessons: Video & editors / PM Lessons: Payments"
Cohesion: 0.67
Nodes (3): PM Lessons: Payments, PM lessons: Video & editors, PM Lessons: WhatsApp

### Community 17 - "Claude / LINDSAY — DESIGN FILE (Motion Graphics)"
Cohesion: 0.67
Nodes (3): LINDSAY — DESIGN FILE (Motion Graphics), VALERI — DESIGN FILE (Motion Graphics), Claude

## Knowledge Gaps
- **722 isolated node(s):** `David Iya`, `AI Learns`, `Dmytro`, `Suleiman`, `Nicole` (+717 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 722 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **45 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Lindsay` connect `Lindsay brand deals` to `Chris brand deals`, `Duncan brand deals`, `Brad brand deals`, `Valeri brand deals`, `AI tool (agents/workflow platform) / Nicole - What Performs`, `Emtech / Emtech - What Performs`, `Kling / EezyCollab`, `OneUp / David - What Performs`, `Readdy AI / Lindsay x Readdy Deal`, `Asana / The Shelf`, `Velanir / Botero Labs, Inc.`?**
  _High betweenness centrality (0.547) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `Lindsay` (e.g. with `Loved your video on 'This AI Agent Finds People Already Looking for Your Service'` and `Unknown Brand`) actually correct?**
  _`Lindsay` has 10 INFERRED edges - model-reasoned connections that need verification._
- **What connects `David Iya`, `AI Learns`, `Dmytro` to the rest of the system?**
  _722 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Lindsay brand deals` be split into smaller, more focused modules?**
  _Cohesion score 0.005917159763313609 - nodes in this community are weakly interconnected._
- **Why does `Chris` connect `Chris brand deals` to `Duncan brand deals`, `Brad brand deals`, `Valeri brand deals`, `AI tool (agents/workflow platform) / Nicole - What Performs`, `Emtech / Emtech - What Performs`, `Kling / EezyCollab`, `Vizard / AKG Media`, `Chris - posted scripts / GitHub Repositories`?**
  _High betweenness centrality (0.469) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `Chris` (e.g. with `AI 3D creation platform` and `Unknown Brand`) actually correct?**
  _`Chris` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `Chris brand deals` be split into smaller, more focused modules?**
  _Cohesion score 0.006060606060606061 - nodes in this community are weakly interconnected._