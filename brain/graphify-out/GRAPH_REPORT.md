# Graph Report - sources  (2026-12-15)

## Corpus Check
- Large corpus: 757 files · ~173,400 words. Semantic extraction will be expensive (many Claude tokens). Consider running on a subfolder.

## Summary
- 977 nodes · 977 edges · 180 communities (21 shown, 159 thin omitted)
- Extraction: 92% EXTRACTED · 8% INFERRED · 0% AMBIGUOUS · INFERRED: 76 edges (avg confidence: 0.97)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Lindsay brand deals
- Chris brand deals
- Harsh / Stripe
- Valeri brand deals
- NOOCAP Systems — SOP Library / 02 — Video Review & Approval
- Duncan brand deals
- Brad brand deals
- AI tool (agents/workflow platform) / Lindsay - what performs
- CapCut / Lindsay - brand feedback on our cuts
- Emtech / Emtech - what performs
- House Graphics Catalogue / Chris Graphics Tweaks
- House Style / Chris Style Tweaks
- Newsletter Attribution System / n8n Attribution Workflow
- AI Learns - posted scripts / Claude Code
- 30 Best Claude Plugins / Humanizer
- Kling / EezyCollab
- Dreamina / Katlas Media Limited
- Hyper3D / Noxinfluencer
- Claude Code Club / SelfScale
- Readdy AI / Lindsay x Readdy Deal
- Claude / LINDSAY — DESIGN FILE (Motion Graphics)
- Bluehost / Creator.co
- Squarespace / Marigold Influence
- HoneyBook / Narrative Group
- SpeakOn AI / NOTTA PTE. LTD.
- HubSpot / Red Thread
- Vmake AI / SSG (SSGCN / Automate AI Consulting)
- Asana / The Shelf
- Avori / Duncan - what performs
- Framia Pro / Luminary SM
- OneUp / David - what performs
- Teamily / Widely
- Velanir / Botero Labs, Inc.
- David Iya / David Iya - posted scripts
- Nicole reels: the playbook / tools/nicole-reels: the Nicole reel pipeline
- Noocaptools Gmail Rule / noocaptools@gmail.com
- Avori x Chris
- Avori x Lindsay
- David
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
- Brad - brand feedback on our cuts
- Chris - brand feedback on our cuts
- Duncan - brand feedback on our cuts
- PM lessons: Deals & data
- Accurate Attribution Rule
- Chase Interested Brand Rule
- Contact Splitting Rule
- Follow-up Timing Rule
- Ignore Minor Errors Rule
- Loop-in Take-over Reply Rule
- No Duplicate Drafts Rule
- No Duplicate Tool Access Rule
- No Invented Data Rule
- Nudge Retirement Rule
- Publish Date Confirmations Rule
- Real Inboxes Only Rule
- Sign as Current Creator Rule
- Thread CC Completeness Rule
- PM Lessons: Other
- PM lessons: Payments
- Auto-send Outbox Rule
- Billing Request Stamp Rule
- Final Rate Source Rule
- Greet Recipient Correctly Rule
- Invoice Sent Definition Rule
- Invoice Thread Chase Rule
- Multi-video Billing Timing Rule
- No Creator Tax ID on Invoice Rule
- PM lessons: Video & editors
- PM lessons: WhatsApp
- PM memory: rules and facts Harsh and Pratham taught the PM
- PM memory
- AI Game Studio
- Anthropic Fellows Program
- Obsidian Claude Connector
- Sellbird
- The Agency
- AI Certifications
- Astryx
- Hallmark
- Unslop
- Wan 2.2
- Graphify
- Obsidian
- Instantly
- Loom
- ManyChat
- Metricool

## God Nodes (most connected - your core abstractions)
1. `Lindsay` - 394 edges
2. `Chris` - 385 edges
3. `Harsh` - 27 edges
4. `Duncan` - 25 edges
5. `Brad` - 16 edges
6. `NOOCAP Systems — SOP Library` - 14 edges
7. `Valeri` - 13 edges
8. `CapCut` - 8 edges
9. `Tripo` - 6 edges
10. `Luma AI` - 6 edges

## Surprising Connections (you probably didn't know these)
- `Only noocapcollab contracts are shared` --conceptually_related_to--> `Lindsay`  [INFERRED]
  lessons/whatsapp.md → creators/lindsay.md
- `Every editor ping says in words whether the video is a sponsor, trial or personal` --conceptually_related_to--> `Chris`  [INFERRED]
  lessons/video-editors.md → creators/chris.md
- `Lindsay` --links to--> `AgentHelp.ai`  [EXTRACTED]
  creators/lindsay.md → brands/agenthelp.md
- `Lindsay` --links to--> `Alibaba.com`  [EXTRACTED]
  creators/lindsay.md → brands/alibaba.md
- `Lindsay` --links to--> `Asana`  [EXTRACTED]
  creators/lindsay.md → brands/asana.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Tencent Brand Ecosystem** — brands_tencent, brands_tencentdesignmiora [EXTRACTED 0.90]
- **Attribution Technology Stack** — pages_13_newsletter_attribution_n8n, pages_13_newsletter_attribution_railway_postgres, external_kit_beehiiv [EXTRACTED 0.95]
- **Content & Strategy Flow** — pages_04-daily-script-generation, pages_05-lead-magnet-production, pages_06-manychat-dm-funnels, pages_07-carousel-automation, pages_12-creator-account-access-posting [EXTRACTED 1.00]
- **Lindsay's Brand Partnerships** — brands_100kauctionshq, brands_accomplishr [EXTRACTED 1.00]
- **Motion Studio Design System** — editing_claude, editing_house_style, editing_house_graphics [EXTRACTED 1.00]
- **Video Production Flow** — pages_01-video-assignment-editing-flow, pages_02-video-review-approval, pages_03-motion-studio-setup, pages_14-kpi-tracking-dashboard [EXTRACTED 1.00]
- **Creator Editing Playbooks** — editing_nicole_playbook, editing_tools_lindsay_reels_playbook, editing_lindsay-brief [INFERRED 0.80]
- **Script to Video Production** — scripts_ai-learns, scripts_chris, scripts_david-iya, scripts_duncan, scripts_lindsay, milo [INFERRED 0.80]
- **Claude Web Design Toolkit** — scripts_lindsay_impeccable, scripts_lindsay_humanizer, scripts_valeri_hallmark, scripts_valeri_unslop, scripts_valeri_astryx [INFERRED 0.85]
- **NOOCAP Automation Flow** — systems_n8n-workflows, noocap_pm, scripts_david-iya, scripts_duncan [INFERRED 0.85]
- **Payment Verification Flow** — lessons_payments_thank_you_email, lessons_payments_uninvoiced_payment_claim [INFERRED 0.85]
- **Billing and Invoice Workflow** — lessons_payments_billing_on_approval_auto, lessons_payments_save_billing_details, lessons_payments_posted_sponsor_auto_invoice, lessons_payments_invoice_sent_definition [INFERRED 0.90]
- **Claude Content Automation Stack** — brand_selfscale, scripts_lindsay_hyperframes, scripts_duncan_creatoros [INFERRED 0.90]
- **Content Production Workflow** — creators_brad, creators_chris, creators_duncan, person_prateek, person_prabal [INFERRED 0.90]
- **Contract and Agreement Handling Workflow** — lessons_whatsapp_esign_fonts_not_link, lessons_whatsapp_signed_contract_once, lessons_whatsapp_contract_routing_multi_deal, lessons_whatsapp_countersigned_invoice_trigger, lessons_whatsapp_signed_contract_no_approval [INFERRED 0.90]
- **Email Follow-up Logic** — lessons_emails_chase_interested_brand, lessons_emails_follow_up_timing, lessons_emails_no_follow_up_while_owing, lessons_emails_follow_up_limit [INFERRED 0.90]
- **PM Workflow Primary Actors** — harsh, rudraksh [INFERRED 0.90]
- **Tripo vs Tripo 3D Entity Ambiguity** — brands_tripo, brands_tripo3d [INFERRED 0.90]
- **Video Feedback and Change Routing Flow** — lessons_videoeditors_notes_after_cut_are_video_feedback, lessons_videoeditors_feedback_routing_by_last_sent, lessons_videoeditors_brand_changes_once_per_round, lessons_videoeditors_cut_notes_to_editor_not_writer, lessons_videoeditors_brand_change_notes_routing [INFERRED 0.90]
- **WhatsApp Communication Protocol with Harsh** — lessons_whatsapp_ask_names_real_question, lessons_whatsapp_exact_ask_for_harsh, lessons_whatsapp_ask_harsh_only_facts, lessons_whatsapp_message_replies_to_question, lessons_whatsapp_one_message_per_thing [INFERRED 0.90]
- **Claude Agent Ecosystem** — scripts_duncan_the_agency, scripts_duncan_ai_game_studio, scripts_duncan_sellbird [INFERRED 0.95]
- **PM Communication Governance** — lessons_emails, harsh [INFERRED 1.00]

## Communities (180 total, 159 thin omitted)

### Community 0 - "Lindsay brand deals"
Cohesion: 0.01
Nodes (321): 100k Auctions HQ, 3D model app (from text/images), AI-3D online generator, AI 3D Platform, 3D printer brand (name not specified), 3D printer brand, Aakash (representing an unnamed brand), Aakash (+313 more)

### Community 1 - "Chris brand deals"
Cohesion: 0.01
Nodes (313): AI 3D Creation Platform, ACASIS, Accio Work, Aeocky, Agency 313, AgentHelp.ai, AIFY Media, AIKONIC (+305 more)

### Community 2 - "Harsh / Stripe"
Cohesion: 0.07
Nodes (31): Harsh, PM lessons: Briefs & scripts, PM Lessons: Emails, Chasing Posting Time Rule, Cut Email Repeat Answer Rule, Draft Obsolescence Rule, Fixed Reply Auto-Send Rule, Follow-up Limit Rule (+23 more)

### Community 3 - "Valeri brand deals"
Cohesion: 0.09
Nodes (24): Arch Agency, House of Marketers, Kudos Narratives, Partnerly, ElevenLabs, Fish Audio, Higgsfield, Holo AI (+16 more)

### Community 4 - "NOOCAP Systems — SOP Library / 02 — Video Review & Approval"
Cohesion: 0.18
Nodes (17): Brand Deals Pipeline, EDIT TRACKER, 01 — Video Assignment & Editing Flow, 02 — Video Review & Approval, 03 — Motion Studio Setup, 04 — Daily Script Generation, 05 — Lead Magnet Production, 06 — ManyChat DM Funnels (+9 more)

### Community 5 - "Duncan brand deals"
Cohesion: 0.13
Nodes (16): ChatGPT, Flova AI, Fotor, AI Inspo, Manyfast, Median.co, Octo Browser, Pokee AI (+8 more)

### Community 6 - "Brad brand deals"
Cohesion: 0.18
Nodes (13): NJ Agency, Buzzy AI, Luma AI, Migoo (in-person session), PromoCut, Unknown, Virash AI, Walala.ai (+5 more)

### Community 7 - "AI tool (agents/workflow platform) / Lindsay - what performs"
Cohesion: 0.22
Nodes (9): Aries, Bison, Ready, AI tool (agents/workflow platform), Nicole, NOOCAP PM, Lindsay - what performs, Nicole - what performs (+1 more)

### Community 8 - "CapCut / Lindsay - brand feedback on our cuts"
Cohesion: 0.25
Nodes (8): Faved, GlobeInflu, GrowMaxValue, Mediacube, CapCut, Topview AI, Weglot, Lindsay - brand feedback on our cuts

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

### Community 13 - "AI Learns - posted scripts / Claude Code"
Cohesion: 0.50
Nodes (4): Claude Code, AI Learns, Milo, AI Learns - posted scripts

### Community 14 - "30 Best Claude Plugins / Humanizer"
Cohesion: 0.50
Nodes (4): 30 Best Claude Plugins, Humanizer, HyperFrames, Impeccable

### Community 15 - "Kling / EezyCollab"
Cohesion: 0.67
Nodes (3): EezyCollab, Kling, Manus AI

### Community 16 - "Dreamina / Katlas Media Limited"
Cohesion: 0.67
Nodes (3): Katlas Media Limited, ViralVibe LLC, Dreamina

### Community 17 - "Hyper3D / Noxinfluencer"
Cohesion: 0.67
Nodes (3): Noxinfluencer, CES 2027, Hyper3D

### Community 18 - "Claude Code Club / SelfScale"
Cohesion: 0.67
Nodes (3): SelfScale, Claude Code Club, Creator OS

### Community 19 - "Readdy AI / Lindsay x Readdy Deal"
Cohesion: 0.67
Nodes (3): Readdy AI, Harper Collins, Lindsay x Readdy Deal

### Community 20 - "Claude / LINDSAY — DESIGN FILE (Motion Graphics)"
Cohesion: 0.67
Nodes (3): LINDSAY — DESIGN FILE (Motion Graphics), VALERI — DESIGN FILE (Motion Graphics), Claude

## Knowledge Gaps
- **728 isolated node(s):** `David Iya`, `AI Learns`, `Dmytro`, `Suleiman`, `Nicole` (+723 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 808 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **159 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Lindsay` connect `Lindsay brand deals` to `Chris brand deals`, `Valeri brand deals`, `Duncan brand deals`, `Brad brand deals`, `AI tool (agents/workflow platform) / Lindsay - what performs`, `CapCut / Lindsay - brand feedback on our cuts`, `Emtech / Emtech - what performs`, `Kling / EezyCollab`, `Dreamina / Katlas Media Limited`, `Hyper3D / Noxinfluencer`, `Readdy AI / Lindsay x Readdy Deal`, `Bluehost / Creator.co`, `SpeakOn AI / NOTTA PTE. LTD.`, `Vmake AI / SSG (SSGCN / Automate AI Consulting)`, `Asana / The Shelf`, `Avori / Duncan - what performs`, `OneUp / David - what performs`, `Teamily / Widely`, `Velanir / Botero Labs, Inc.`?**
  _High betweenness centrality (0.396) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `Lindsay` (e.g. with `Lindsay reels — playbook` and `Only noocapcollab contracts are shared`) actually correct?**
  _`Lindsay` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `David Iya`, `AI Learns`, `Dmytro` to the rest of the system?**
  _728 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Lindsay brand deals` be split into smaller, more focused modules?**
  _Cohesion score 0.006230529595015576 - nodes in this community are weakly interconnected._
- **Why does `Chris` connect `Chris brand deals` to `Lindsay brand deals`, `Valeri brand deals`, `Duncan brand deals`, `Brad brand deals`, `AI tool (agents/workflow platform) / Lindsay - what performs`, `CapCut / Lindsay - brand feedback on our cuts`, `Emtech / Emtech - what performs`, `Kling / EezyCollab`, `Dreamina / Katlas Media Limited`, `Hyper3D / Noxinfluencer`, `Bluehost / Creator.co`, `HoneyBook / Narrative Group`, `SpeakOn AI / NOTTA PTE. LTD.`, `HubSpot / Red Thread`, `Vmake AI / SSG (SSGCN / Automate AI Consulting)`, `Avori / Duncan - what performs`, `Framia Pro / Luminary SM`, `Teamily / Widely`?**
  _High betweenness centrality (0.388) - this node is a cross-community bridge._
- **Are the 7 inferred relationships involving `Chris` (e.g. with `Prabal` and `PRATEEK`) actually correct?**
  _`Chris` has 7 INFERRED edges - model-reasoned connections that need verification._
- **Should `Chris brand deals` be split into smaller, more focused modules?**
  _Cohesion score 0.006309148264984227 - nodes in this community are weakly interconnected._