# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary users** *(inferred from codebase)*: Independent freelancers, small design/development studios, and agency leads who receive informal client requests (via WhatsApp, email, DMs, or raw discovery notes) and need to clarify scope before sending a quote or proposal.

## Product Purpose

**BriefReady** turns messy, ambiguous client messages into structured, evidence-backed, quote-ready project briefs—complete with a deliverables checklist, ambiguity and contradiction flags, and prioritized client clarification questions—without inventing unconfirmed scope.

Success means a user can paste any client request, immediately see what is confirmed versus missing or risky, copy targeted clarification questions or lock confirmed client answers live, and watch readiness move to quote-ready with every detail traceable to verbatim client wording.

## Positioning

- **Zero-Assumption Scoping**: Every confirmed requirement, flag, and deliverables item traces directly back to exact client quotes (`100% verbatim quotes`, `0% invented scope`). Nothing is silently assumed or hallucinated.
- **Deterministic Offline Core + Optional AI**: Instant local scoping analysis works out of the box with no account or backend dependency, complemented by an optional server-side Gemini check and a 20-case benchmark suite.

## Operating Context

- **Core workflows**:
  - **Architectural Scope Desk** (`Desk`): Paste or open a client message, inspect verbatim highlights and a 6-segment Scope Meter (`Project`, `Pages`, `Features`, `Content`, `Deadline`, `Handover`), lock answers inline or paste a client reply, and copy ready-to-send clarification questions.
  - **Inbox Triage**: Batch-score multiple incoming client leads at once, ranked riskiest-first by quote readiness.
  - **Studio Guardrails**: Maintain custom red-flag watchlists and reusable proposal clauses with a Live Phrase Radar.
  - **Scope Patterns & Benchmark**: Review recurring client gaps across saved briefs alongside a 20-case accuracy benchmark.
  - **Connect API Workbench**: Test `POST /api/analyze`, `POST /api/reconcile-reply`, and `GET /api/health` endpoints with live JSON responses and copyable code snippets.
- **Usage environment** *(inferred from codebase)*: Desktop-primary studio workspace with responsive support, supporting both calm Bright and Dark modes for extended scoping sessions.

## Capabilities and Constraints

- **Web stack**: React SPA on Vite with Tailwind CSS and an Express server (`server.ts`) hosting `/api/*` routes.
- **Local-first storage** *(inferred from codebase)*: Briefs, guardrails, and user preferences persist locally in the browser without requiring user authentication.
- **Undecided / open product facts**:
  - Whether multi-user workspace sharing or team collaboration will be added later.
  - Specific target client verticals beyond general web, app, and design/branding engagements.

## Brand Commitments

- **Name**: BriefReady
- **Identity constraint** *(confirmed across user requests)*: Must remain 100% original and distinct—calm, cool, architectural, and free of copied patterns from other review tools. Light and Dark modes should stay soft and cool rather than harsh pure white or pure black.
- **Voice**: Plain-language, calm, direct, and studio-grade—no filler, jargon walls, or noisy telemetry.

## Evidence on Hand

- Built-in sample client requests (`src/data/samples.ts`) and a 20-case benchmark suite (`src/data/benchmarkSuite.ts`) for live demonstration and accuracy verification.
- No customer testimonials, external case studies, pricing tiers, or press logos exist—do not fabricate any.

## Product Principles

1. **Zero invented scope**: Surface ambiguity honestly instead of filling gaps with guesses.
2. **Evidence stays visible**: Keep the original client wording pinned beside findings and the live scope sheet so every decision is verifiable at a glance.
3. **One-step resolution**: Moving from an open question to a locked scope detail should take minimal clicks and immediately reflect in the readiness meter.
4. **Calm clarity over clutter**: Prioritize scanability, quiet visual rhythm, and plain language over dashboards crowded with widgets.

## Accessibility & Inclusion

- Standard web accessibility *(inferred)*: Readable contrast in both Bright and Dark themes, clear keyboard focus states, and plain-language labels.
