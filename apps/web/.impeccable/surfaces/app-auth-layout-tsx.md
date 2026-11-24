---
version: 1
slug: "app-auth-layout-tsx"
primary_target: "app/(auth)/layout.tsx"
related_targets: ["app/(auth)/login/page.tsx","app/(auth)/signup/page.tsx"]
---

# Auth pages (sign-in, create account, and the steps between)

Scope: every route under `app/(auth)` shares one layout. Mode: Persuade on the illustrated panel, Operate on the form. Daily staff sign in here; owners create the firm here.

Audience and job: existing staff get in fast; a new owner sees that Veenix runs real renovation work and creates the account. Proof is the product's own vocabulary (stages, site updates, VeenBot), never invented customers or numbers.

Constraints: keep the Lightning-derived indigo (`--primary`); new Veenix mark lives on auth pages only; no new dependencies; motion respects `prefers-reduced-motion`; the form never waits on the illustration.

Quality bar: Salesforce login (user-named, 2026-11-23).

## Direction contract

THESIS: The category-standard split screen, played straight: a white form column beside an indigo panel. It refuses the empty gradient-plus-screenshot panel: the panel is a living renovation site.

OWN-WORLD: Light app ground with a white form card on the left; an indigo field (#213082 to #141d52) on the right holding a white illustration card. Illustrations are Storyset Pana (semi-flat), accent recoloured to #213082, credited on the panel. Amber (#f59e0b) only marks the active stage. System UI type; the wordmark is the only display moment.

STORY: Staff see their trade at work, recognise it, and sign in without friction. A new owner reads "every job, lead to invoice" and creates the firm.

FIRST VIEWPORT: Left 40% on the light app ground: Veenix mark top-left, the form in a white card (title, fields, full-width indigo button), then secondary routes as separate link cards (icon, title, one line, arrow) that rise in one after another. Right 60%: a stage headline that changes with the job stage, clickable stage pills (Lead, Quotation, Site work, Invoice) with a progress line, then a white 3:2 illustration card (centred, fills the remaining height) with the VeenBot bubble overlapping its top-left corner; the illustration swaps per stage: designer with plan and swatches, signing a contract, crew with plan and crane, invoice. Storyset credit bottom-right.

FORM: canon (standing door), chosen by the user; code-led; composition from `.impeccable/sketches/canon.html`. seed:3eb6b7e998188438

SIGNATURE INTERACTION: One 6.5s stage clock (JS) drives headline, message and scene together; clicking a stage jumps there and restarts its time. Motion grammar: old headline leaves in 0.2s, new arrives with 0.6s ease-out-expo; illustrations crossfade with a small settle and carry gentle loops inside each SVG (floating swatches and papers, swaying crane and plant); reduced motion holds each stage still and stops autoplay.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
