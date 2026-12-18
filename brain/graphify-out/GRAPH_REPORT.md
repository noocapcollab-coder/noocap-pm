# Graph Report - sources  (2026-12-18)

## Corpus Check
- Large corpus: 783 files · ~178,031 words. Semantic extraction will be expensive (many Claude tokens). Consider running on a subfolder.

## Summary
- 885 nodes · 1009 edges · 66 communities (19 shown, 47 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 66 edges (avg confidence: 0.99)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Lindsay brand deals
- Chris brand deals
- Duncan brand deals
- Brad brand deals
- Valeri brand deals
- NOOCAP Systems — SOP Library / 02 — Video Review & Approval
- Emtech / Emtech - what performs
- House Graphics Catalogue / Chris Graphics Tweaks
- House Style / Chris Style Tweaks
- Newsletter Attribution System / n8n Attribution Workflow
- AI Learns / AI Learns Scripts
- Harsh / PM lessons: Emails
- Kling / EezyCollab
- Hyper3D / NoxInfluencer
- HighLevel / Social Automata / noocapcollab
- OneUp / David - what performs
- Readdy AI / Lindsay x Readdy Deal
- David Iya / David Iya - posted scripts
- Claude / LINDSAY — DESIGN FILE (Motion Graphics)
- Asana / The Shelf
- HighLevel / Social Automata
- Velanir / Botero Labs, Inc.
- Nicole reels: the playbook / tools/nicole-reels: the Nicole reel pipeline
- Other PM Lessons / Test Bank
- WhatsApp / WhatsApp Lessons
- Code Mode / Model Context Protocol (MCP)
- Content OS · YouTube sync / Instagram + Facebook + TikTok sync / NOOCAP — Reel intake (DM → Notion card)
- NOOCAP — EDIT TRACKER watcher / NOOCAP Pipeline Editor Ping Version 2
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
- PRATEEK
- PM lessons: Briefs & scripts
- PM lessons: Deals & data
- PM lessons: Other
- PM lessons: Video & editors
- PM memory: rules and facts Harsh and Pratham taught the PM
- PM memory
- Claude Code Club
- Impeccable
- Matte Peacock
- Ponytail
- Apify
- Graphify
- n8n automations (NOOCAP)
- Lead magnet link lookup
- Outreach · Gmail
- PM · Send Email
- Instantly
- Loom
- ManyChat

## God Nodes (most connected - your core abstractions)
1. `Lindsay` - 418 edges
2. `Chris` - 388 edges
3. `Duncan` - 28 edges
4. `Valeri` - 17 edges
5. `Brad` - 15 edges
6. `NOOCAP Systems — SOP Library` - 14 edges
7. `Chris - brand feedback on our cuts` - 10 edges
8. `CapCut` - 10 edges
9. `Luma AI` - 8 edges
10. `Lindsay - brand feedback on our cuts` - 6 edges

## Surprising Connections (you probably didn't know these)
- `Wan 2.2` --semantically_similar_to--> `Higgsfield`  [INFERRED] [semantically similar]
  scripts/valeri.md → feedback/valeri.md
- `Lindsay` --references--> `Code Mode`  [INFERRED]
  creators/lindsay.md → scripts/lindsay.md
- `Duncan` --references--> `ECC`  [INFERRED]
  creators/duncan.md → scripts/duncan.md
- `Lindsay` --links to--> `Abacus`  [EXTRACTED]
  creators/lindsay.md → brands/abacus.md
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
- **Claude Design & UI Stack** — scripts_duncan_hallmark, scripts_valeri_apple_design, scripts_valeri_unslop, scripts_duncan_impeccable [INFERRED 0.80]
- **Creator Editing Playbooks** — editing_nicole_playbook, editing_tools_lindsay_reels_playbook, editing_lindsay-brief [INFERRED 0.80]
- **Agency Campaign Management** — nj_agency, feedback_chris_upendra_singh, brands_luma [INFERRED 0.85]
- **AI Agent Governance & Testing** — test_bank, lessons_other_md [INFERRED 0.85]
- **Claude Content Automation Flow** — scripts_duncan_selfscale, brands_higgsfield, scripts_valeri_wan_2_2 [INFERRED 0.85]
- **Content Production & Scripting** — scripts_ai_learns, scripts_david_iya, milo [INFERRED 0.85]
- **Agency-Brand Partnerships** — brands_capcut, brands_runway, brands_highlevel, brands_tripo3d, brands_squarespace, brands_zeely [INFERRED 0.90]
- **Creator-Editor-Brand Collaboration Pattern** — creators_chris, feedback_chris_prateek, brands_fotor [INFERRED 0.90]
- **PM Operational Rules** — lessons_briefs-scripts, lessons_deals-data [INFERRED 0.90]
- **NOOCAP Video Production Pipeline** — systems_n8n_workflows_edit_tracker_watcher, systems_n8n_workflows_pipeline_editor_ping, systems_n8n_workflows_reel_intake, systems_n8n_workflows_content_os_sync [INFERRED 0.95]
- **Creator-Brand Collaborations** — creators_lindsay, creators_chris, creators_duncan, creators_valeri, creators_brad [INFERRED 1.00]
- **Creator Collaboration Network** — creators_brad, creators_lindsay, creators_chris [INFERRED 1.00]
- **Creator Performance & Content Tracking** — performance_brad, performance_chris, performance_david, performance_duncan, performance_emtech, performance_lindsay, performance_nicole, performance_valeri [INFERRED 1.00]
- **PM Operational Rulebook** — lessons_emails, lessons_payments, lessons_video_editors [INFERRED 1.00]

## Communities (66 total, 47 thin omitted)

### Community 0 - "Lindsay brand deals"
Cohesion: 0.01
Nodes (330): 100k Auctions HQ, 3D model app (from text/images), AI-3D online generator, AI 3D Platform, 3D printer brand (name not specified), 3D printer brand, Aakash (representing an unnamed brand), Aakash (+322 more)

### Community 1 - "Chris brand deals"
Cohesion: 0.01
Nodes (328): AI 3D creation platform (brand name undisclosed), AI 3D creation platform, Abacus, ACASIS, Accio Work, Aeocky, Agency 313, AIFY Media (+320 more)

### Community 2 - "Duncan brand deals"
Cohesion: 0.06
Nodes (40): Avori, ChatGPT, Dreamina, Emergent, Flova AI, Fotor, Framia Pro, HoneyBook (+32 more)

### Community 3 - "Brad brand deals"
Cohesion: 0.07
Nodes (37): Creator.co, Faved, Aries, Bison, Bluehost, Buzzy AI, CapCut, Luma AI (+29 more)

### Community 4 - "Valeri brand deals"
Cohesion: 0.09
Nodes (27): Kudos Narratives, Arch Influencer Agency, ElevenLabs, Fish Audio, Higgsfield, Holo AI, JEEVMEDIA, Kimi (+19 more)

### Community 5 - "NOOCAP Systems — SOP Library / 02 — Video Review & Approval"
Cohesion: 0.17
Nodes (18): Brand Deals Pipeline, EDIT TRACKER, 01 — Video Assignment & Editing Flow, 02 — Video Review & Approval, 03 — Motion Studio Setup, 04 — Daily Script Generation, 05 — Lead Magnet Production, 06 — ManyChat DM Funnels (+10 more)

### Community 6 - "Emtech / Emtech - what performs"
Cohesion: 0.40
Nodes (5): Instantly.ai, Microsoft, Polsia, Emtech, Emtech - what performs

### Community 7 - "House Graphics Catalogue / Chris Graphics Tweaks"
Cohesion: 0.40
Nodes (5): Chris Graphics Tweaks, House Graphics Catalogue, Lindsay Graphics Tweaks, Nicole Graphics Tweaks, Valeri Graphics Tweaks

### Community 8 - "House Style / Chris Style Tweaks"
Cohesion: 0.40
Nodes (5): Chris Style Tweaks, House Style, Lindsay Style Tweaks, Nicole Style Tweaks, Valeri Style Tweaks

### Community 9 - "Newsletter Attribution System / n8n Attribution Workflow"
Cohesion: 0.40
Nodes (5): Kit/beehiiv Newsletter, Skool Community, n8n Attribution Workflow, Railway Postgres Database, Newsletter Attribution System

### Community 10 - "AI Learns / AI Learns Scripts"
Cohesion: 0.50
Nodes (4): AI Learns, Milo Auto-edit Routine, AI Learns - posted scripts, AI Learns Scripts

### Community 11 - "Harsh / PM lessons: Emails"
Cohesion: 0.83
Nodes (4): Harsh, PM lessons: Emails, PM lessons: Payments, Video & Editor Lessons

### Community 12 - "Kling / EezyCollab"
Cohesion: 0.67
Nodes (3): EezyCollab, Kling, Manus AI

### Community 13 - "Hyper3D / NoxInfluencer"
Cohesion: 0.67
Nodes (3): NoxInfluencer, Hyper3D, Renoise

### Community 14 - "HighLevel / Social Automata / noocapcollab"
Cohesion: 0.67
Nodes (3): HighLevel / Social Automata, noocapcollab, Sophia

### Community 15 - "OneUp / David - what performs"
Cohesion: 0.67
Nodes (3): OneUp, David, David - what performs

### Community 16 - "Readdy AI / Lindsay x Readdy Deal"
Cohesion: 0.67
Nodes (3): Readdy AI, Harper Collins, Lindsay x Readdy Deal

### Community 17 - "David Iya / David Iya - posted scripts"
Cohesion: 0.67
Nodes (3): David Iya, David Iya - posted scripts, David Iya Scripts

### Community 18 - "Claude / LINDSAY — DESIGN FILE (Motion Graphics)"
Cohesion: 0.67
Nodes (3): LINDSAY — DESIGN FILE (Motion Graphics), VALERI — DESIGN FILE (Motion Graphics), Claude

## Knowledge Gaps
- **704 isolated node(s):** `Dmytro`, `Suleiman`, `Nicole`, `Adgence`, `AhaCreator` (+699 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 704 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **47 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Lindsay` connect `Lindsay brand deals` to `Chris brand deals`, `Duncan brand deals`, `Brad brand deals`, `Valeri brand deals`, `Emtech / Emtech - what performs`, `Kling / EezyCollab`, `Hyper3D / NoxInfluencer`, `HighLevel / Social Automata / noocapcollab`, `OneUp / David - what performs`, `Readdy AI / Lindsay x Readdy Deal`, `Asana / The Shelf`, `HighLevel / Social Automata`, `Velanir / Botero Labs, Inc.`, `Code Mode / Model Context Protocol (MCP)`?**
  _High betweenness centrality (0.545) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `Lindsay` (e.g. with `Loved your video on 'This AI Agent Finds People Already Looking for Your Service'` and `Migoo`) actually correct?**
  _`Lindsay` has 5 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Dmytro`, `Suleiman`, `Nicole` to the rest of the system?**
  _704 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Lindsay brand deals` be split into smaller, more focused modules?**
  _Cohesion score 0.006060606060606061 - nodes in this community are weakly interconnected._
- **Why does `Chris` connect `Chris brand deals` to `Lindsay brand deals`, `Duncan brand deals`, `Brad brand deals`, `Valeri brand deals`, `Emtech / Emtech - what performs`, `Kling / EezyCollab`, `Hyper3D / NoxInfluencer`, `HighLevel / Social Automata`?**
  _High betweenness centrality (0.506) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `Chris` (e.g. with `AI 3D creation platform` and `Migoo`) actually correct?**
  _`Chris` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Should `Chris brand deals` be split into smaller, more focused modules?**
  _Cohesion score 0.006097560975609756 - nodes in this community are weakly interconnected._