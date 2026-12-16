# Graph Report - sources  (2026-12-16)

## Corpus Check
- Large corpus: 769 files · ~174,250 words. Semantic extraction will be expensive (many Claude tokens). Consider running on a subfolder.

## Summary
- 880 nodes · 943 edges · 112 communities (18 shown, 94 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 29 edges (avg confidence: 0.99)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Lindsay brand deals
- Chris brand deals
- Valeri brand deals
- NOOCAP Systems — SOP Library / Stripe
- Duncan brand deals
- Brad brand deals
- Chris - brand feedback on our cuts / Fotor
- AI tool (agents/workflow platform) / Nicole - what performs
- Emtech / Emtech - what performs
- House Graphics Catalogue / Chris Graphics Tweaks
- House Style / Chris Style Tweaks
- Newsletter Attribution System / n8n Attribution Workflow
- Noxinfluencer / Hyper3D
- CapCut / Lindsay - brand feedback on our cuts
- AI Learns - posted scripts / Claude Code
- Kling / EezyCollab
- Readdy AI / Lindsay x Readdy Deal
- Claude / LINDSAY — DESIGN FILE (Motion Graphics)
- OiiOii / Luminary SM
- HubSpot / Red Thread
- Vmake AI / SSG (SSGCN / Automate AI Consulting)
- OneUp / David - what performs
- Teamily / Widely
- Velanir / Botero Labs, Inc.
- David Iya / David Iya - posted scripts
- Nicole reels: the playbook / tools/nicole-reels: the Nicole reel pipeline
- Aakash
- Avori x Chris
- Avori x Lindsay
- Tech and AI brands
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
- Duncan - brand feedback on our cuts
- PM lessons: Briefs & scripts
- PM lessons: Deals & data
- PM lessons: Emails
- PM lessons: Other
- PM lessons: Payments
- Answer Inside Chase Rule
- Auto-send Outbox Rule
- Billing Details No Cap Rule
- Billing on Approval Auto Rule
- Billing Request Stamp Rule
- Final Rate Source Rule
- Greet Recipient Correctly Rule
- Invoice Sent Definition Rule
- Invoice Thread Chase Rule
- Multi-video Billing Timing Rule
- No Billing Reminder Unanswered Rule
- No Creator Tax ID on Invoice Rule
- Posted Sponsor Auto-Invoice Rule
- Reissue Invoice Requirements Rule
- Revised Invoice No Chase Rule
- Save Billing Details Rule
- PM lessons: Video & editors
- PM lessons: WhatsApp
- PM memory: rules and facts Harsh and Pratham taught the PM
- PM memory
- n8n automations (NOOCAP)
- Instantly
- Loom
- ManyChat
- Metricool

## God Nodes (most connected - your core abstractions)
1. `Lindsay` - 400 edges
2. `Chris` - 381 edges
3. `Duncan` - 25 edges
4. `Brad` - 15 edges
5. `NOOCAP Systems — SOP Library` - 14 edges
6. `Valeri` - 13 edges
7. `Chris - brand feedback on our cuts` - 9 edges
8. `Tripo` - 6 edges
9. `CapCut` - 6 edges
10. `Stripe` - 6 edges

## Surprising Connections (you probably didn't know these)
- `Duncan` --references--> `Prabal`  [INFERRED]
  creators/duncan.md → feedback/brad.md
- `Duncan` --references--> `PRATEEK`  [INFERRED]
  creators/duncan.md → feedback/brad.md
- `Lindsay` --links to--> `Abacus`  [EXTRACTED]
  creators/lindsay.md → brands/abacus.md
- `Lindsay` --links to--> `Aderra`  [EXTRACTED]
  creators/lindsay.md → brands/aderra.md
- `Lindsay` --links to--> `Atlabs`  [EXTRACTED]
  creators/lindsay.md → brands/atlabs.md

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
- **Lindsay Brand Inbound Leads** — creators_lindsay, brands_lovedyourvideoonthisagentfindspeoplealreadylookingforyourser, brands_unknown [INFERRED 0.85]
- **Payment Verification Flow** — lessons_payments_thank_you_email, lessons_payments_uninvoiced_payment_claim [INFERRED 0.85]
- **Billing and Invoice Workflow** — lessons_payments_billing_on_approval_auto, lessons_payments_save_billing_details, lessons_payments_posted_sponsor_auto_invoice, lessons_payments_invoice_sent_definition [INFERRED 0.90]
- **Content Production Workflow** — creators_brad, feedback_chris, creators_duncan, person_prateek, person_prabal [INFERRED 0.90]
- **Contract and Agreement Handling Workflow** — lessons_whatsapp_esign_fonts_not_link, lessons_whatsapp_signed_contract_once, lessons_whatsapp_contract_routing_multi_deal, lessons_whatsapp_countersigned_invoice_trigger, lessons_whatsapp_signed_contract_no_approval [INFERRED 0.90]
- **Tripo Brand Entities** — brands_tripo, brands_tripo3d [INFERRED 0.90]
- **WhatsApp Communication Protocol with Harsh** — lessons_whatsapp_ask_names_real_question, lessons_whatsapp_exact_ask_for_harsh, lessons_whatsapp_ask_harsh_only_facts, lessons_whatsapp_message_replies_to_question, lessons_whatsapp_one_message_per_thing [INFERRED 0.90]

## Communities (112 total, 94 thin omitted)

### Community 0 - "Lindsay brand deals"
Cohesion: 0.01
Nodes (322): 100k Auctions HQ, 3D model app (from text/images), AI-3D online generator, AI 3D Platform, 3D printer brand (name not specified), 3D printer brand, Aakash (representing an unnamed brand), Accomplishr (+314 more)

### Community 1 - "Chris brand deals"
Cohesion: 0.01
Nodes (318): AI 3D creation platform (brand name undisclosed), Abacus, ACASIS, Accio Work, Aderra, Aeocky, Agency 313, AIFY Media (+310 more)

### Community 2 - "Valeri brand deals"
Cohesion: 0.09
Nodes (24): Arch Agency, House of Marketers, Kudos Narratives, Lua Group, ElevenLabs, Fish Audio, Higgsfield, Holo AI (+16 more)

### Community 3 - "NOOCAP Systems — SOP Library / Stripe"
Cohesion: 0.12
Nodes (23): Chase Only Sent Unpaid Rule, Pay Method Preference Rule, Platform Invoice Details Rule, Payment Thank You Rule, Uninvoiced Payment Claim Rule, Brand Deals Pipeline, EDIT TRACKER, 01 — Video Assignment & Editing Flow (+15 more)

### Community 4 - "Duncan brand deals"
Cohesion: 0.11
Nodes (19): Marigold Influence, Avori, ChatGPT, Flova AI, Framia Pro, AI Inspo, Median.co, Octo Browser (+11 more)

### Community 5 - "Brad brand deals"
Cohesion: 0.16
Nodes (15): Creator.co, Quil Media, Bluehost, Buzzy AI, Luma AI, Migoo (in-person session), PromoCut, Unknown (+7 more)

### Community 6 - "Chris - brand feedback on our cuts / Fotor"
Cohesion: 0.22
Nodes (9): NOTTA PTE. LTD., Dreamina, Emergent, Fotor, HoneyBook, Inworld, Manyfast, SpeakOn AI (+1 more)

### Community 7 - "AI tool (agents/workflow platform) / Nicole - what performs"
Cohesion: 0.29
Nodes (7): Aries, Bison, Ready, AI tool (agents/workflow platform), Nicole, Lindsay - what performs, Nicole - what performs

### Community 8 - "Emtech / Emtech - what performs"
Cohesion: 0.40
Nodes (5): Instantly.ai, Microsoft, Polsia, Emtech, Emtech - what performs

### Community 9 - "House Graphics Catalogue / Chris Graphics Tweaks"
Cohesion: 0.40
Nodes (5): Chris Graphics Tweaks, House Graphics Catalogue, Lindsay Graphics Tweaks, Nicole Graphics Tweaks, Valeri Graphics Tweaks

### Community 10 - "House Style / Chris Style Tweaks"
Cohesion: 0.40
Nodes (5): Chris Style Tweaks, House Style, Lindsay Style Tweaks, Nicole Style Tweaks, Valeri Style Tweaks

### Community 11 - "Newsletter Attribution System / n8n Attribution Workflow"
Cohesion: 0.40
Nodes (5): Kit/beehiiv Newsletter, Skool Community, n8n Attribution Workflow, Railway Postgres Database, Newsletter Attribution System

### Community 12 - "Noxinfluencer / Hyper3D"
Cohesion: 0.50
Nodes (4): Noxinfluencer, CES 2027, Hyper3D, Renoise

### Community 13 - "CapCut / Lindsay - brand feedback on our cuts"
Cohesion: 0.50
Nodes (4): CapCut, Topview AI, Weglot, Lindsay - brand feedback on our cuts

### Community 14 - "AI Learns - posted scripts / Claude Code"
Cohesion: 0.50
Nodes (4): Claude Code, AI Learns, Milo, AI Learns - posted scripts

### Community 15 - "Kling / EezyCollab"
Cohesion: 0.67
Nodes (3): EezyCollab, Kling, Manus AI

### Community 16 - "Readdy AI / Lindsay x Readdy Deal"
Cohesion: 0.67
Nodes (3): Readdy AI, Harper Collins, Lindsay x Readdy Deal

### Community 17 - "Claude / LINDSAY — DESIGN FILE (Motion Graphics)"
Cohesion: 0.67
Nodes (3): LINDSAY — DESIGN FILE (Motion Graphics), VALERI — DESIGN FILE (Motion Graphics), Claude

## Knowledge Gaps
- **686 isolated node(s):** `David Iya`, `AI Learns`, `Dmytro`, `Suleiman`, `Nicole` (+681 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 720 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **94 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Lindsay` connect `Lindsay brand deals` to `Chris brand deals`, `Valeri brand deals`, `Duncan brand deals`, `Brad brand deals`, `Chris - brand feedback on our cuts / Fotor`, `AI tool (agents/workflow platform) / Nicole - what performs`, `Emtech / Emtech - what performs`, `Noxinfluencer / Hyper3D`, `CapCut / Lindsay - brand feedback on our cuts`, `Kling / EezyCollab`, `Readdy AI / Lindsay x Readdy Deal`, `OiiOii / Luminary SM`, `Vmake AI / SSG (SSGCN / Automate AI Consulting)`, `OneUp / David - what performs`, `Teamily / Widely`, `Velanir / Botero Labs, Inc.`?**
  _High betweenness centrality (0.488) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `Duncan` (e.g. with `Prabal` and `PRATEEK`) actually correct?**
  _`Duncan` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `David Iya`, `AI Learns`, `Dmytro` to the rest of the system?**
  _686 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Lindsay brand deals` be split into smaller, more focused modules?**
  _Cohesion score 0.006211180124223602 - nodes in this community are weakly interconnected._
- **Why does `Chris` connect `Chris brand deals` to `Lindsay brand deals`, `Valeri brand deals`, `Duncan brand deals`, `Brad brand deals`, `Chris - brand feedback on our cuts / Fotor`, `AI tool (agents/workflow platform) / Nicole - what performs`, `Emtech / Emtech - what performs`, `Noxinfluencer / Hyper3D`, `CapCut / Lindsay - brand feedback on our cuts`, `Kling / EezyCollab`, `OiiOii / Luminary SM`, `HubSpot / Red Thread`, `Vmake AI / SSG (SSGCN / Automate AI Consulting)`, `Teamily / Widely`?**
  _High betweenness centrality (0.469) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `Brad` (e.g. with `Prabal` and `PRATEEK`) actually correct?**
  _`Brad` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `Chris brand deals` be split into smaller, more focused modules?**
  _Cohesion score 0.006289308176100629 - nodes in this community are weakly interconnected._