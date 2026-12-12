# Graph Report - sources  (2026-12-12)

## Corpus Check
- Large corpus: 739 files · ~169,523 words. Semantic extraction will be expensive (many Claude tokens). Consider running on a subfolder.

## Summary
- 851 nodes · 952 edges · 74 communities (17 shown, 57 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 6 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Lindsay brand deals
- Chris brand deals
- Duncan brand deals
- David Iya - posted scripts / Duncan - posted scripts
- Valeri brand deals
- NOOCAP Systems — SOP Library / 02 — Video Review & Approval
- AI tool (agents/workflow platform) / Lindsay - what performs
- Harsh / PM lessons: Briefs & scripts
- Harsh Koli / PM lessons: Emails
- Emtech / Emtech - what performs
- House Graphics Catalogue / Chris Graphics Tweaks
- House Style / Chris Style Tweaks
- Newsletter Attribution System / n8n Attribution Workflow
- CodeRabbit / Chris - posted scripts
- Kling / EezyCollab
- Readdy AI / Lindsay x Readdy Deal
- Claude / LINDSAY — DESIGN FILE (Motion Graphics)
- Hyper3D / NoxInfluencer
- Asana / The Shelf
- David / OneUp
- Velanir / Botero Labs, Inc.
- Nicole reels: the playbook / tools/nicole-reels: the Nicole reel pipeline
- Auto-send safety via lib/outbox.js / lib/outbox.js
- Billing ask on video approval / Multi-video billing timing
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
- Prabal
- Sumith
- Agency Thread Greeting Rule
- Newsletter vs Brand Deal Rule
- NOOCAP Inbox Identification Rule
- Emoji Reaction Rule
- Thread ID Format Rule
- Bounced Address Rule
- Follow-up Cadence Rule
- Answer newest email to the sender
- Sign as the current creator
- Follow-up waits from newest email
- No tool-access ask if already provided
- No duplicate drafting
- No follow-up while we owe work
- Never invent codes or dates
- Nudge is dead once brand answers
- Script Approval Auto-Send Rule
- PM Lessons: Other
- PM lessons: Payments
- Billing details from files
- No billing reminder while unanswered
- Payment chase logic
- Pay the way the brand said
- Payment reminders always go out
- Platform invoice rules
- PM memory: rules and facts Harsh and Pratham taught the PM
- PM memory
- Instantly
- Loom
- ManyChat
- Metricool

## God Nodes (most connected - your core abstractions)
1. `Lindsay` - 379 edges
2. `Chris` - 373 edges
3. `Duncan` - 25 edges
4. `David Iya - posted scripts` - 19 edges
5. `Brad` - 14 edges
6. `NOOCAP Systems — SOP Library` - 14 edges
7. `Valeri` - 13 edges
8. `Chris - brand feedback on our cuts` - 9 edges
9. `Luma AI` - 7 edges
10. `CapCut` - 6 edges

## Surprising Connections (you probably didn't know these)
- `Lindsay` --links to--> `Abacus`  [EXTRACTED]
  creators/lindsay.md → brands/abacus.md
- `Lindsay` --links to--> `AgentHelp.ai`  [EXTRACTED]
  creators/lindsay.md → brands/agenthelp.md
- `Lindsay` --links to--> `Asana`  [EXTRACTED]
  creators/lindsay.md → brands/asana.md
- `Lindsay` --links to--> `Atlabs`  [EXTRACTED]
  creators/lindsay.md → brands/atlabs.md
- `Lindsay` --links to--> `August`  [EXTRACTED]
  creators/lindsay.md → brands/august.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **ElevenLabs Whitelisting Quotes** — brands_elevenlabs, creators_valeri [EXTRACTED 0.85]
- **Agency Mediated Brand Deals** — brands_holo, brands_honeybook, brands_kling, brands_manus [EXTRACTED 0.90]
- **Claude Code Ecosystem** — claude_code, rtk, ui_ux_pro_max, ponytail, graphify, stick_scene, sellbird, ultrasales [EXTRACTED 0.90]
- **Tencent Brand Ecosystem** — brands_tencent, brands_tencentdesignmiora [EXTRACTED 0.90]
- **Attribution Technology Stack** — pages_13_newsletter_attribution_n8n, pages_13_newsletter_attribution_railway_postgres, external_kit_beehiiv [EXTRACTED 0.95]
- **Open Source AI Alternatives** — twenty, documenso, listmonk, postiz, opencut, voicestudio, open_generative_ai [EXTRACTED 0.95]
- **EezyCollab Brand Partnerships** — agency_eezycollab, brands_kling, brands_manus [EXTRACTED 1.00]
- **Content OS Creators** — creators_chris, performance_david, creators_duncan, creators_emtech, creators_lindsay, creators_nicole, creators_valeri [EXTRACTED 1.00]
- **Content & Strategy Flow** — pages_04-daily-script-generation, pages_05-lead-magnet-production, pages_06-manychat-dm-funnels, pages_07-carousel-automation, pages_12-creator-account-access-posting [EXTRACTED 1.00]
- **Lindsay's Brand Partnerships** — brands_100kauctionshq, brands_accomplishr [EXTRACTED 1.00]
- **Luma AI Creator Network** — brands_luma, creators_chris, creators_lindsay, creators_duncan, creators_brad [EXTRACTED 1.00]
- **Motion Studio Design System** — editing_claude, editing_house_style, editing_house_graphics [EXTRACTED 1.00]
- **Video Production Flow** — pages_01-video-assignment-editing-flow, pages_02-video-review-approval, pages_03-motion-studio-setup, pages_14-kpi-tracking-dashboard [EXTRACTED 1.00]
- **Creator-Brand Collaboration Workflow** — brands_capcut, brands_dreamina, brands_luma, brands_teamily [INFERRED 0.80]
- **Creator Editing Playbooks** — editing_nicole_playbook, editing_tools_lindsay_reels_playbook, editing_lindsay-brief [INFERRED 0.80]
- **Email Communication Standards** — lessons_emails_md_creator_signature_rule, lessons_emails_md_attachment_verification, lessons_emails_md_address_correct_contact, lessons_emails_md_no_invented_data [INFERRED 0.80]
- **Script to Video Production** — scripts_ai-learns, scripts_chris, scripts_david-iya, scripts_duncan, scripts_lindsay, milo [INFERRED 0.80]
- **Shared Tools Promotion** — selfscale, sellbird, obsidian [INFERRED 0.80]
- **Video Production Team** — prateek, feedback_duncan_sumith, feedback_duncan_prabal [INFERRED 0.80]
- **Automated Email Safety Guards** — lessons_deals_data_thread_id_rule, lessons_deals_data_noocap_inbox_rule, lessons_emails_bounce_rule [INFERRED 0.85]
- **Billing and Invoicing Workflow** — lessons_payments_md_billing_on_approval, lessons_payments_md_billing_details_source, lessons_payments_md_multi_video_billing, lessons_payments_md_payment_reminder_persistence [INFERRED 0.85]
- **NOOCAP Automation Flow** — systems_n8n-workflows, noocap_pm, scripts_david-iya, scripts_duncan [INFERRED 0.85]
- **Harsh Escalation & Approval Flow** — harsh_koli, lessons_deals_data_brand_walkaway_rule, lessons_emails_harsh_authority_rule, lessons_emails_bounce_rule [INFERRED 0.90]
- **PM Workflow Primary Actors** — harsh, rudraksh [INFERRED 0.90]

## Communities (74 total, 57 thin omitted)

### Community 0 - "Lindsay brand deals"
Cohesion: 0.01
Nodes (311): 100k Auctions HQ, AI-3D online generator, AI 3D Platform, 3D printer brand (name not specified), 3D printer brand, Aakash (representing an unnamed brand), Aakash, Accomplishr (+303 more)

### Community 1 - "Chris brand deals"
Cohesion: 0.01
Nodes (306): AI 3D Creation Platform, Abacus, ACASIS, Accio Work, Aeocky, Agency 313, AgentHelp.ai, AIFY Media (+298 more)

### Community 2 - "Duncan brand deals"
Cohesion: 0.05
Nodes (50): Luminary SM, Faved, Marigold Influence, NJ Agency, Quil Media, Red Thread, Avori, Buzzy AI (+42 more)

### Community 3 - "David Iya - posted scripts / Duncan - posted scripts"
Cohesion: 0.08
Nodes (28): Claude Code, AI Learns, David Iya, Distribb, Documenso, Graphify, Kolibri, Listmonk (+20 more)

### Community 4 - "Valeri brand deals"
Cohesion: 0.12
Nodes (19): Partnerly, ElevenLabs, Fish Audio, Higgsfield, Holo AI, Kimi, KooKo AI, Lovart (+11 more)

### Community 5 - "NOOCAP Systems — SOP Library / 02 — Video Review & Approval"
Cohesion: 0.17
Nodes (18): Brand Deals Pipeline, EDIT TRACKER, 01 — Video Assignment & Editing Flow, 02 — Video Review & Approval, 03 — Motion Studio Setup, 04 — Daily Script Generation, 05 — Lead Magnet Production, 06 — ManyChat DM Funnels (+10 more)

### Community 6 - "AI tool (agents/workflow platform) / Lindsay - what performs"
Cohesion: 0.22
Nodes (9): Aries, Bison, Ready, AI tool (agents/workflow platform), Nicole, NOOCAP PM, Lindsay - what performs, Nicole - what performs (+1 more)

### Community 7 - "Harsh / PM lessons: Briefs & scripts"
Cohesion: 0.25
Nodes (8): Harsh, PM lessons: Briefs & scripts, Never say 'here is' without attachment, Tool-access email never replaces an answer, No chase without invoice, PM lessons: Video & editors, PM Lessons: WhatsApp, Rudraksh (Script Writer)

### Community 8 - "Harsh Koli / PM lessons: Emails"
Cohesion: 0.33
Nodes (6): Harsh Koli, PM lessons: Deals & data, Brand Walkaway Rule, PM lessons: Emails, Harsh Approval Authority, Tool Access Email Rule

### Community 9 - "Emtech / Emtech - what performs"
Cohesion: 0.40
Nodes (5): Instantly.ai, Microsoft, Polsia, Emtech, Emtech - what performs

### Community 10 - "House Graphics Catalogue / Chris Graphics Tweaks"
Cohesion: 0.40
Nodes (5): Chris Graphics Tweaks, House Graphics Catalogue, Lindsay Graphics Tweaks, Nicole Graphics Tweaks, Valeri Graphics Tweaks

### Community 11 - "House Style / Chris Style Tweaks"
Cohesion: 0.40
Nodes (5): Chris Style Tweaks, House Style, Lindsay Style Tweaks, Nicole Style Tweaks, Valeri Style Tweaks

### Community 12 - "Newsletter Attribution System / n8n Attribution Workflow"
Cohesion: 0.40
Nodes (5): Kit/beehiiv Newsletter, Skool Community, n8n Attribution Workflow, Railway Postgres Database, Newsletter Attribution System

### Community 13 - "CodeRabbit / Chris - posted scripts"
Cohesion: 0.67
Nodes (3): DevTools Academy, CodeRabbit, Chris - posted scripts

### Community 14 - "Kling / EezyCollab"
Cohesion: 0.67
Nodes (3): EezyCollab, Kling, Manus AI

### Community 15 - "Readdy AI / Lindsay x Readdy Deal"
Cohesion: 0.67
Nodes (3): Readdy AI, Harper Collins, Lindsay x Readdy Deal

### Community 16 - "Claude / LINDSAY — DESIGN FILE (Motion Graphics)"
Cohesion: 0.67
Nodes (3): LINDSAY — DESIGN FILE (Motion Graphics), VALERI — DESIGN FILE (Motion Graphics), Claude

## Knowledge Gaps
- **679 isolated node(s):** `David Iya`, `AI Learns`, `Dmytro`, `Suleiman`, `Nicole` (+674 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 679 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **57 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Lindsay` connect `Lindsay brand deals` to `Chris brand deals`, `Duncan brand deals`, `David Iya - posted scripts / Duncan - posted scripts`, `Valeri brand deals`, `AI tool (agents/workflow platform) / Lindsay - what performs`, `Emtech / Emtech - what performs`, `Kling / EezyCollab`, `Readdy AI / Lindsay x Readdy Deal`, `Hyper3D / NoxInfluencer`, `Asana / The Shelf`, `David / OneUp`, `Velanir / Botero Labs, Inc.`?**
  _High betweenness centrality (0.520) - this node is a cross-community bridge._
- **What connects `David Iya`, `AI Learns`, `Dmytro` to the rest of the system?**
  _679 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Lindsay brand deals` be split into smaller, more focused modules?**
  _Cohesion score 0.006430868167202572 - nodes in this community are weakly interconnected._
- **Why does `Chris` connect `Chris brand deals` to `Lindsay brand deals`, `Duncan brand deals`, `Valeri brand deals`, `AI tool (agents/workflow platform) / Lindsay - what performs`, `Emtech / Emtech - what performs`, `CodeRabbit / Chris - posted scripts`, `Kling / EezyCollab`, `Hyper3D / NoxInfluencer`?**
  _High betweenness centrality (0.494) - this node is a cross-community bridge._
- **Should `Chris brand deals` be split into smaller, more focused modules?**
  _Cohesion score 0.006535947712418301 - nodes in this community are weakly interconnected._
- **Should `Duncan brand deals` be split into smaller, more focused modules?**
  _Cohesion score 0.053061224489795916 - nodes in this community are weakly interconnected._
- **Should `David Iya - posted scripts / Duncan - posted scripts` be split into smaller, more focused modules?**
  _Cohesion score 0.07671957671957672 - nodes in this community are weakly interconnected._