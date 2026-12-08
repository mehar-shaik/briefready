---
name: BriefReady
description: Calm, precision pre-quote scope desk for web freelancers and boutique studios.
colors:
  studio-cobalt: "#1d4ed8"
  studio-cobalt-deep: "#1e40af"
  cobalt-tint: "#dde7fb"
  mineral-chalk: "#ebeff3"
  drafting-surface: "#f5f7f9"
  drafting-inset: "#e3e8ee"
  slate-shell: "#14202c"
  hairline-slate: "#d2dae2"
  strong-slate: "#b6c3cf"
  deep-ink: "#121c26"
  secondary-ink: "#435464"
  muted-ink: "#5d6f80"
  verified-emerald: "#0f7651"
  amber-draft: "#a6520a"
  crimson-risk: "#be123c"
  fjord-canvas: "#121921"
  fjord-surface: "#18222c"
  fjord-shell: "#0d131a"
  fjord-ink: "#eaf0f6"
  fjord-cobalt: "#60a5fa"
typography:
  display:
    fontFamily: "Schibsted Grotesk, system-ui, -apple-system, sans-serif"
    fontSize: "2.35rem"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Schibsted Grotesk, system-ui, -apple-system, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 700
    lineHeight: 1.18
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Schibsted Grotesk, system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Schibsted Grotesk, system-ui, -apple-system, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.06em"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.studio-cobalt}"
    textColor: "{colors.drafting-surface}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.studio-cobalt-deep}"
  button-secondary:
    backgroundColor: "{colors.drafting-surface}"
    textColor: "{colors.deep-ink}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
  surface-panel:
    backgroundColor: "{colors.drafting-surface}"
    textColor: "{colors.deep-ink}"
    rounded: "{rounded.lg}"
    padding: "20px"
  input-field:
    backgroundColor: "{colors.drafting-surface}"
    textColor: "{colors.deep-ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  nav-shell:
    backgroundColor: "{colors.slate-shell}"
    textColor: "{colors.drafting-surface}"
    height: "52px"
---

# Design System: BriefReady

## Overview

**Creative North Star: "The Mineral Studio Specification Desk"**

BriefReady is a focused pre-quote workspace modeled after an architectural drafting desk and a calm editorial ledger. Every screen rests on tinted cool mineral grounds — Mineral Chalk in Bright mode and Deep Mineral Fjord in Dark mode — anchored at the top by a committed dark Slate Shell navigation bar. Content uses single-elevation hairline borders, clean horizontal dividers, and tabular typography so freelancers spot missing scope and quote risk in seconds.

Decorative clutter is strictly excluded: no grid overlays, no ambient glow blobs, no eyebrow kickers above headlines, no circular progress rings, and no nested card-inside-card stacks.

**Key Characteristics:**
- Tinted cool mineral grounds (never pure white or pure black) with high-contrast slate ink
- Committed dark Slate Shell top chrome paired with crisp 2px active route rules
- Hairline-divided specification ledgers instead of shadowed card walls
- Signature 6-Slot Precision Scope Ruler replacing circular gauges across Desk Home and Scope Desk

## Colors

A restrained cool-slate mineral palette led by one Cobalt action accent and three semantic tones reserved strictly for scope status.

### Primary
- **Studio Cobalt** (`#1d4ed8` bright / `#60a5fa` dark): Primary actions (`Open Desk`, `Lock`, `Scan brief`), active nav indicator, focus rings, and text carets.
- **Studio Cobalt Deep** (`#1e40af` bright / `#93c5fd` dark): Hover and active state for primary buttons.
- **Cobalt Tint** (`#dde7fb` bright / `#1a2d45` dark): Text selection and subtle active states.

### Neutral
- **Mineral Chalk / Fjord Canvas**: Base viewport ground across all routes.
- **Drafting Surface / Fjord Surface**: Primary panels, ledgers, inputs, and secondary buttons.
- **Drafting Inset**: Recessed transcript reading surfaces and segmented control tracks.
- **Slate Shell / Fjord Shell**: Persistent top navigation bar and dark API/code consoles.
- **Hairline Slate & Strong Slate**: 1px structural dividers, panel outlines, and input strokes.
- **Deep Ink / Secondary Ink / Muted Ink**: Three-step WCAG AA contrast ladder across both themes.

### Semantic Status
- **Verified Emerald**: Confirmed scope dimensions, verified exact-quote highlights, passing grades (`A`/`B`), and solve progress banners.
- **Amber Draft**: Vague client phrases, needs-clarification items, and Grade `C` caution states.
- **Crimson Risk**: Missing scope essentials, timeline/scope tensions, and Grade `D`/`F` risk warnings.

**The One-Accent Rule.** Studio Cobalt appears only on interactive primary actions, active route indicators, and keyboard focus states.

**The Grounded Contrast Rule.** Pure white and pure black never appear on screen backgrounds; surfaces step within the cool mineral slate ramp.

## Typography

**Display & Body Font:** Schibsted Grotesk (`system-ui, -apple-system, sans-serif`)
**Label/Mono Font:** JetBrains Mono (`ui-monospace, SFMono-Regular, Menlo, monospace`)

**Character:** Schibsted Grotesk brings crisp editorial authority to client transcripts and headings; JetBrains Mono locks scores, letter grades, and payloads into aligned tabular columns.

### Hierarchy
- **Display** (700, `2rem`–`2.35rem`, `1.08` leading, `-0.025em` tracking): Primary page titles with zero eyebrow kicker above.
- **Headline** (700, `1.5rem`–`1.625rem`, `1.18` leading): Top-level headings for studio views.
- **Title** (600, `0.95rem`–`1rem`, `1.35` leading): Pane headers and ledger titles.
- **Body** (400, `0.875rem`–`1.0625rem`, `1.6` leading): Client transcripts render at `17px`; supporting prose stays near `65ch`.
- **Label / Mono** (500–600, `0.6875rem`–`0.75rem`, `tabular-nums`): Scope ruler ticks, grades, timestamps, verbatim quotes, and API JSON.

**The Tabular Numeric Rule.** Every grade, readiness percentage, finding count, and accuracy readout uses `JetBrains Mono` with `tabular-nums`.

## Layout

Centered `max-w-7xl` (`1280px`) canvas (`px-4 sm:px-6 lg:px-8`) below a sticky `52px` Slate Shell header. Desk Home uses a `5/7` asymmetric hero above a unified briefs ledger and 3-column Studio Tool Ledger. Architectural Scope Desk uses a full-width Command Ribbon and 6-Slot Precision Scope Ruler over a `60/40` (`7/5`) split pairing the pinned client transcript with a sticky tabbed workbench. All views collapse cleanly to a single column on mobile (`390px`) with zero horizontal overflow.

## Elevation & Depth

Flat by default. Hierarchy comes from tonal mineral surface steps (`Canvas` -> `Surface` -> `Inset`) and `1px` hairlines. Drop shadows appear only on modal dialogs (`CommandPaletteModal`, `ClientSignOffModal`) and the scroll-to-top button.

**The Single-Elevation Ledger Rule.** Never nest rounded cards inside rounded cards; group related rows inside one hairline-bordered panel separated by `divide-y` or `divide-x`.

## Shapes

Tight architectural radii: `8px` (`rounded-lg`) for panels and ledgers, `6px` (`rounded-md`) for buttons and inputs, `4px` (`rounded`) for status micro-tags, and `12px` (`rounded-xl`) for modal sheets. Inline transcript highlights are flat unrounded spans anchored by a `2px` bottom status rule.

## Components

- **Buttons**: `6px` radius, `140ms` exponential-out hover transitions; Primary uses solid Studio Cobalt; Secondary uses Drafting Surface with `1px` hairline border.
- **Navigation**: `52px` dark Slate Shell top bar with brand emblem left, 5 flat text links center (`2px` `#60a5fa` active underline), theme toggle + `New brief` button right.
- **Inputs**: Drafting Surface fill, `1px` hairline stroke, Cobalt caret, and `2px` Cobalt `:focus-visible` ring.
- **6-Slot Precision Scope Ruler**: Six hairline-divided columns (`Project`, `Pages`, `Features`, `Content`, `Deadline`, `Handover`) with `3px` status bars and monospaced states; clicking any slot on the Scope Desk jumps directly to that finding and flashes its source text.

## Do's and Don'ts

### Do:
- **Do** use semantic CSS custom properties (`--bg-canvas`, `--bg-surface`, `--border-hairline`, `--ink-primary`, `--accent`) so Bright and Dark modes stay synchronized.
- **Do** use hairline-divided ledgers (`divide-y`) and `tabular-nums` monospaced metrics.
- **Do** use the 6-Slot Precision Scope Ruler for readiness summaries.

### Don't:
- **Don't** add eyebrow kickers, grid backgrounds, `blur-3xl` blobs, `backdrop-blur` glass cards, or circular SVG progress rings.
- **Don't** pair `2px` accent borders with rounded corners on inline highlights or badges.
- **Don't** hardcode raw white, black, or legacy hex values in components.
