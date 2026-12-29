<div align="center">

# BriefReady

**Turn unclear client requests into clear, actionable project briefs.**

Paste a client message, upload a document (PDF, DOCX, TXT, MD, JPG, PNG), or record/upload a meeting (in-person, online Chrome/Edge tab audio, or audio file). BriefReady verifies every extracted point directly against the source (**Direct quote**, **Paraphrase**, **Assumption**, **Uncertain**, **Unsupported**, or **Unverified**), sorts decisions into **Confirmed**, **Unclear**, or **Missing**, and builds an editable brief, deliverables checklist, and prioritised questions before you quote.

<p>
  <a href="https://briefready-gules.vercel.app/"><img src="https://img.shields.io/badge/Live_Demo-briefready--gules.vercel.app-111111?style=flat-square" alt="Live Demo" /></a>
  <a href="https://github.com/drono243/briefready"><img src="https://img.shields.io/badge/GitHub-drono243%2Fbriefready-24292f?style=flat-square&logo=github" alt="GitHub Repository" /></a>
  <img src="https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7.x-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Gemini_API-%40google%2Fgenai-4285f4?style=flat-square&logo=google&logoColor=white" alt="Google Gemini API" />
  <img src="https://img.shields.io/badge/Deploy-Vercel-000000?style=flat-square&logo=vercel&logoColor=white" alt="Deployed on Vercel" />
</p>

**[Live Demo](https://briefready-gules.vercel.app/) · [Source Code](https://github.com/drono243/briefready) · [How It Works](#how-it-works) · [Getting Started](#getting-started) · [API Reference](#api-documentation)**

</div>

---

## Product Screenshots

All screenshots below were captured directly from the running BriefReady application in headless Chromium (`1280x860`, except `05-deliverables-checklist.png` at `1280x960`) across live **Gemini-powered** sessions (`gemini-3.5-flash-lite`, zero console or page errors). Screenshots `01` and `09`–`16` reflect the updated navbar, 3 MB limits, OCR, Meeting-to-Review, and Evidence Verification UI.

### 1. Request Intake

<p align="center">
  <img src="docs/screenshots/01-intake.png" alt="BriefReady request intake screen with merged navbar, Get results primary button, Upload file, Record meeting, 3 MB scan/audio limits, and sample controls" width="100%" />
</p>

*Paste a client message (20 to 12,000 characters), load a local document or scan (`Upload file`), start a meeting recording (`Record meeting`), or try one of the built-in samples (**Try sample meeting**, **Try sample scan**, *Very vague*, *Partly clear*, *Contradictory*).*

### 2. Requirement Analysis & Conflict Detection (Live Gemini)

<p align="center">
  <img src="docs/screenshots/02-analysis-workspace.png" alt="BriefReady live Gemini analysis workspace showing the verdict card, My Projects context bar, annotated original request, and C1 conflict warning in the Notes rail" width="100%" />
</p>

*Live Gemini review of the **Contradictory** sample. Pairs the quote-readiness verdict and **My Projects** context bar with the annotated original message on the left and the structured Notes rail (highlighting conflict **C1**) on the right.*

### 3. Original Text With Evidence Highlighting & 12-Topic Grid

<p align="center">
  <img src="docs/screenshots/03-evidence-highlighting.png" alt="Annotated original request with Confirmed solid underlines, Unclear wavy underlines, Never mentioned topic chips, 12 project decisions grid, and live C1 conflict card" width="100%" />
</p>

*Verbatim evidence marks appear directly on the original text: solid underlines for **Confirmed** facts, wavy underlines for **Unclear** wording, conflict badges (**C1**), and dashed chips for **Missing** topics. Selecting any card jumps straight to its exact quote.*

### 4. Editable Project Brief (`Partly clear` Bakery Sample)

<p align="center">
  <img src="docs/screenshots/04-editable-brief.png" alt="BriefReady Brief tab displaying Confirmed and Unclear underlines on the bakery sample alongside Copy brief, Copy as plain text, Download .md buttons, and the editable Project brief" width="100%" />
</p>

*Live Gemini review of the **Partly clear** bakery sample (`Settled 3 of 12 · Vague 3 · Not mentioned 6`). The brief builds client-side strictly from **Confirmed** items without an extra model call, with inline editing, copy Markdown/plain text, and `.md` download.*

### 5. Brief Evidence & 12-Topic Decision Coverage

<p align="center">
  <img src="docs/screenshots/05-deliverables-checklist.png" alt="12 project decisions grid alongside the structured Project brief showing verbatim quotes for confirmed fields and To be confirmed for unresolved fields" width="100%" />
</p>

*Every one of the 12 core project decisions shows whether it is Settled, Vague, or Not mentioned, while the Project brief cites exact client quotes for settled sections and marks every unresolved field `To be confirmed`.*

### 6. Prioritised Client Questions

<p align="center">
  <img src="docs/screenshots/06-client-questions.png" alt="Ask tab listing Priority 1 client questions for the bakery sample beside the annotated original request" width="100%" />
</p>

*Follow-up questions are ranked by impact (**Priority 1** for scope, price, or deadline; **Priority 2** for content and responsibilities; **Priority 3** for preferences) and formatted for copying into Chat or Email.*

### 7. Scope Lock & Change Check

<p align="center">
  <img src="docs/screenshots/07-scope-lock.png" alt="Scope tab showing locked Scope v1 snapshot with 5 agreed points, 9 not agreed yet, Copy/WhatsApp/email actions, Client replied YES checkbox, and Change check composer" width="100%" />
</p>

*Lock Confirmed requirements into versioned snapshots (`Scope v1`), copy or share the agreement message, record client confirmation, and check any new client message against the locked scope.*

### 8. Multi-Project Management Dashboard (`My Projects`)

<p align="center">
  <img src="docs/screenshots/08-projects-dashboard.png" alt="My Projects dashboard displaying two independent Gemini-reviewed client projects stored locally in browser IndexedDB with search, filters, sorting dropdown, and Import backup / New Project controls" width="100%" />
</p>

*Organize independent client projects locally in browser **IndexedDB** with no sign-up wall (optional local-only accounts are available at `/signup` and `/login`): search, Active/Archived/All filter, custom sort menu, versioned review histories, and JSON backup import/export.*

### 9. Scanned PDF & Image OCR — Quick Check

<p align="center">
  <img src="docs/screenshots/09-ocr-quick-check.png" alt="BriefReady OCR Quick check card showing two uncertain lines alongside the side-by-side preview of harborview-bakery-scan-sample.pdf and a single Get results button" width="100%" />
</p>

*Clicking **Try sample scan** (or uploading a scanned PDF, JPG, or PNG up to **3 MB**) opens the compact **Quick check** card showing only lines that need review next to a zoomable page preview before running the analysis.*

### 10. Evidence Verification Across Extracted Items

<p align="center">
  <img src="docs/screenshots/13-evidence-verification.png" alt="Analysis workspace for the scanned bakery sample displaying Direct quote, Paraphrase, Assumption, and Uncertain evidence verification filter pills alongside View source scan and Edit text and re-analyse" width="100%" />
</p>

*Every extracted point from text, documents, scans, or meetings is code-checked against its exact source and labelled (**Direct quote**, **Paraphrase**, **Assumption**, **Uncertain**, **Unsupported**, or **Unverified**), with filter pills right inside the Notes rail.*

### 11. OCR Source Highlighting (`View in source`)

<p align="center">
  <img src="docs/screenshots/10-ocr-source-modal.png" alt="View in source modal for harborview-bakery-scan-sample.pdf page 2 highlighting line 2 as uncertain and line 3 as the matched quote" width="100%" />
</p>

*Selecting **View in source** on any extracted item opens the scanned document viewer on the exact page with the matched line highlighted, plus an **Edit text and re-analyse** action.*

### 12. Record Online Meeting (Tab Audio + Mic)

<p align="center">
  <img src="docs/screenshots/11-meeting-recorder-online.png" alt="Record meeting modal open to the Online meeting tab showing the required participant consent checkbox, 3-step Chrome or Edge tab-audio setup instructions, and the 10-minute / 3 MB limit" width="100%" />
</p>

*Behind the mandatory participant consent checkbox, **Record meeting** offers **Record live**, **Online meeting** (desktop Chrome or Edge tab audio mixed with echo-cancelled mic via the Web Audio API, **32 kbps**, never recording screen video), and **Upload audio** (max **10 min** / **3 MB**).*

### 13. Meeting Transcript Quick Check

<p align="center">
  <img src="docs/screenshots/12-meeting-quick-check.png" alt="Meeting Quick check card for greenleaf-studio-kickoff-sample.wav showing audio playback, speaker rename controls, readable timestamped transcript lines with Edit toggles, and a single Get results button" width="100%" />
</p>

*Sample and transcribed meetings open in the same **Quick check** flow with built-in audio playback, inline speaker renaming, readable timestamped lines (with optional per-line **Edit**), and one **Get results** button.*

### 14. Meeting-to-Review Results & Conflict Detection

<p align="center">
  <img src="docs/screenshots/14-meeting-results.png" alt="Meeting review results for greenleaf-studio-kickoff-sample.wav showing Play and view transcript controls, conflict C1, and code-verified evidence pills" width="100%" />
</p>

*Reviewing a meeting transcript highlights changed commitments as conflicts (**C1**), keeps **Direct quote** / **Paraphrase** / **Assumption** / **Uncertain** verification labels, and provides **Play & view transcript**, **Edit transcript**, and **Delete recording** controls.*

### 15. For Organizers Walkthrough (`/organizers`)

<p align="center">
  <img src="docs/screenshots/15-organizers-overview.png" alt="BriefReady For organizers page with the two-minute walkthrough, Load this sample card, and section navigation" width="100%" />
</p>

*Dedicated `/organizers` page giving reviewers a two-minute guided walkthrough using the built-in samples, architecture notes, and Round 3 feature summary.*

### 16. Privacy Policy & File/Audio Limits (`/privacy`)

<p align="center">
  <img src="docs/screenshots/16-privacy-limits.png" alt="BriefReady Privacy Policy section 3 detailing local browser parsing for 5 MB documents, 3 MB OCR scans and images, and 3 MB / 10-minute 32 kbps consented meeting audio" width="100%" />
</p>

*Documents the **5 MB** local document limit, **3 MB** OCR scan/image and meeting audio limits (encoded at **32 kbps** with automatic stop before **3 MB**), mandatory consent gate, and zero server-side file retention.*

---

## Problem and Solution

Freelance projects rarely start with a complete specification. Clients send short messages like *"Build a modern website quickly"*, leaving out page counts, budgets, real deadlines, ownership of copy and assets, and what "finished" means. When a freelancer fills those blanks silently, small ambiguities turn into rework, unpaid extras, and scope disputes.

**BriefReady** acts as a strict proofreader before you reply:

1. **Separates facts from assumptions.** Only wording directly present in the client's message can be marked **Confirmed**.
2. **Flags vague language and gaps.** Subjective adjectives (*modern*, *simple*, *minimal*, *premium*), budgets without currency (*40k*), dates without a year (*before Diwali*), and omitted topics are surfaced explicitly.
3. **Turns gaps into ready-to-send paperwork.** Confirmed facts generate an editable brief and deliverables checklist; unclear and missing points become prioritised questions you can copy directly to email or chat.

---

## Key Features

Every feature below is implemented in the current repository:

- **Evidence Verification:** Every extracted requirement includes `evidenceType` (`direct_quote`, `paraphrase`, or `assumption`), `evidence[]` spans (`sourceId`, `exactText`), `confidence`, and a one-line `reason`. Server code (`locateQuoteInText`, `src/lib/evidenceVerify.ts`) independently verifies every `exactText` against the stated source (ignoring only case, spacing, and quote-mark style) and assigns the code-verified label: **Direct quote**, **Paraphrase**, **Assumption**, **Uncertain**, **Unsupported**, or **Unverified**. Unsupported quotes lose quotation styling and cannot stay **Confirmed**.
- **Requirement classification:** Sorts every extracted point into **Confirmed**, **Unclear**, or **Missing** across 12 fixed decision topics (`goal`, `audience`, `pages`, `features`, `content`, `assets`, `timeline`, `budget`, `hosting`, `maintenance`, `approval`, `definition of done`).
- **Scanned PDF & Image Support (OCR):** Single unified upload area supports `.pdf`, `.jpg`, `.jpeg`, and `.png` up to **3 MB** for OCR (plus local text-selectable `.pdf`, `.docx`, `.txt`, `.md` up to **5 MB**). Text-selectable documents extract locally in the browser (`pdfjs-dist` worker, `mammoth` worker) and go straight to analysis. Scanned PDFs and images extract automatically via `POST /api/ocr` (strict JSON `pages[] > lines[] > { text, uncertain, note }`, magic-byte validation, password-protected PDF detection, clear `413` handling), followed by a compact **Quick check** card for uncertain lines only, **View in source** (file, page, highlighted line), and **Edit text and re-analyse**. Includes a fictional sample scan.
- **Meeting-to-Review:** Next to upload, **Record meeting** supports three modes behind a mandatory **"All participants agreed to be recorded"** consent gate (also enforced server-side):
  - **Record live** (in-person microphone, **32 kbps**, auto-stops at **10 minutes** or before **3 MB** while keeping the recording), with Pause, Stop and transcribe, Discard confirmation, and live level bar.
  - **Record online meeting** (desktop Chrome or Edge): captures tab audio via `getDisplayMedia` (requiring video+audio, never recording screen video) and local microphone via `getUserMedia` with echo cancellation, mixes both into an audio-only stream via the Web Audio API at **32 kbps** (auto-stops at **10 minutes** or before **3 MB**, keeping the recording), displays **Meeting audio** and **Your mic** level meters, blocks starting if `"Share tab audio"` is off (with Retry), and keeps everything recorded if tab sharing ends.
  - **Upload audio:** `.mp3`, `.wav`, `.m4a`, `.webm`, and `.mp4` up to **3 MB** / **10 minutes** (keeps base64 JSON safely under Vercel's **4.5 MB** request body limit).
  - Audio is transcribed verbatim inline via `POST /api/transcribe`, reviewed via a compact **Quick check** card with editable speaker names and playback, and linked from extracted items by speaker, timestamp, and exact quote (clicking jumps and plays that moment). Includes a fictional sample meeting with a changed-budget conflict (`$3,500` vs `$3,200`).
- **Vague wording & missing-decision detection:** Deterministic rules flag subjective terms, budgets without a currency, dates without a year, and omitted topics from the 12-item checklist (`quote: null`). Modal wording (*may*, *might*, *preferably*) is preserved rather than turned into *must*.
- **Conflict warnings:** Three-layer conflict detection (deterministic scope/value/exclusion rules plus model-reported pairs) quotes both conflicting statements side by side and adds a neutral clarification question without picking a side.
- **Editable project brief, checklist & prioritised questions:** Built client-side strictly from **Confirmed** items with zero extra model calls, plus inline editing, copy/export (Markdown, plain text, Chat, Email), follow-up reply updates (`POST /api/followup`, up to 6 replies) with **automatic reconciliation** when a follow-up explicitly excludes a previously confirmed feature (with Undo), and staged progress feedback (`Reading request...` → `Matching exact quotes...` → `Checking quote blockers...`).
- **Scope lock & change check:** Lock Confirmed points into versioned snapshots (up to 5 versions) inside the **Scope** tab and check new client asks via `POST /api/scope-check`.
- **Walkthrough video tutorial (`#tutorial`):** Native 16:9 walkthrough (`public/tutorial.mp4`, HTTP byte-range serving in `server.ts`) lazy-mounted behind a Play button with `preload="none"` so zero video bytes download on initial page load.
- **Per-review URLs & autosave:** Dedicated routes (`/reviews/new`, `/reviews/:id`, `/reviews/:id/loading`, `/reviews/:id/check`, `/reviews/:id/results`) with per-review IndexedDB drafts (`briefready_review_drafts_db` storing text, OCR file previews, recorded/uploaded audio blobs, edits, confirmations, results, and step) and a per-review task registry so concurrent reviews never mix data and late/cancelled AI responses cannot overwrite the open review.
- **Multi-project management & backups:** Independent projects on `/projects` (**My Projects**) in IndexedDB (`briefready_projects_db`) with versioned review histories, search/filter/sort, and Zod-validated JSON backup export/import.
- **Optional local browser accounts (`/signup`, `/login`):** Optional local-only accounts in IndexedDB (`briefready_auth_db`) with WebCrypto **PBKDF2-SHA256** (`600,000` iterations) and zero server auth calls.
- **Light & dark themes + supporting pages:** Semantic CSS tokens and self-hosted variable fonts (**Hanken Grotesk** + **Instrument Sans**) power both themes, with lazy-loaded `/projects`, `/organizers`, `/about`, `/contact`, `/privacy`, `/terms`, `/signup`, and `/login` pages (zero `"Preparing your workspace..."` splash flash on static routes) plus a Not Found page for invalid URLs.

---

## How It Works

```mermaid
flowchart LR
    A["Client Request<br/>(paste, local doc, OCR scan, or audio)"] --> B["Input Validation<br/>(Zod, sanitize, magic bytes, rate limits)"]
    B --> C["Gemini Extraction<br/>(structured JSON, store: false)"]
    C --> D["Evidence Verification<br/>(verbatim quote match & offsets)"]
    D --> E["Deterministic Rules<br/>(vague terms, currency, dates, conflicts)"]
    B -. "If model fails" .-> E
    E --> F["Confirmed / Unclear / Missing<br/>+ 12-Topic Checklist"]
    F --> G["User Review & Edits<br/>(approve replies, resolve conflicts)"]
    G --> H["Editable Brief<br/>(Confirmed items only)"]
    G --> I["Deliverables Checklist"]
    G --> J["Prioritised Questions"]
    H --> K["Copy / Download .md"]
    I --> K
    J --> K
```

If Gemini is unreachable, times out after 25 seconds, or returns invalid JSON after retrying, BriefReady still returns a `partial: true` review built from the deterministic rules so vague terms, missing topics, and rule-detected conflicts remain visible.

---

## Architecture

BriefReady runs as a React + Vite single-page application paired with a stateless Express API deployed as a Vercel serverless function. It has **no server database** and **no server-side user authentication** (optional accounts are local-only in browser IndexedDB).

```mermaid
flowchart TB
    subgraph Browser["Browser (Client)"]
        UI["React 19 + TypeScript UI<br/>(Intake, Projects, Paper, Notes, Brief, Ask, Scope)"]
        Extract["Local File Extractor<br/>(pdfjs-dist worker + mammoth)"]
        Builders["Client Builders<br/>(briefBuilder, askBuilder, scopeBuilder)"]
        IDB[("IndexedDB + localStorage<br/>(projects, per-review drafts & audio/OCR previews,<br/>optional local auth, JSON backup, theme)")]
    end

    subgraph Server["Express API (server/app.ts / Vercel api/index.ts)"]
        MW["Security Middleware<br/>(Origin check, JSON caps, Rate limit, Zod, Magic bytes)"]
        Routes["API Routes<br/>(/api/review, /api/ocr, /api/transcribe,<br/>/api/followup, /api/scope-check,<br/>/api/feedback, /api/config, /api/health, /api/diag)"]
        Verify["Evidence Verification & Rules Engine<br/>(server/rules.ts, src/lib/evidenceVerify.ts)"]
        GeminiWrap["Gemini Client<br/>(server/gemini.ts, random delimiter, inline <=3 MB)"]
    end

    External["Google Gemini API<br/>(@google/genai, store: false)"]

    Extract -- "Extracted text (or base64 scan/audio)" --> UI
    UI <--> Builders
    UI <--> IDB
    UI -- "POST JSON (same-origin)" --> MW
    MW --> Routes
    Routes --> GeminiWrap
    GeminiWrap -- "Untrusted text/file inside random delimiter" --> External
    External -- "Structured JSON" --> GeminiWrap
    GeminiWrap --> Verify
    Verify -- "Verified ReviewResult / OCR / Transcript" --> UI
```

---

## Technology Stack

Every dependency below was verified directly against `package.json`:

| Layer | Technologies | Role |
| --- | --- | --- |
| **Frontend** | React `^19.0.1`, React DOM `^19.0.1`, TypeScript `^7.0.2`, Vite `^8.3.0`, Tailwind CSS `^4.3.3` (`@tailwindcss/vite`) | Single-page workspace, typed state, theme tokens, and fast production bundling |
| **UI, Icons & Motion** | `lucide-react` `^1.94.0`, `gsap` `^3.15.1`, `@paper-design/shaders-react` `^0.0.84` | Accessible UI icons, landing page motion, and subtle wave shader on the home screen |
| **Client File Parsing** | `pdfjs-dist` `^6.5.438`, `mammoth` `^1.13.1` | Browser-only text extraction for PDF, DOCX, TXT, and MD (no server upload) |
| **Backend** | Node.js, Express `^4.21.2`, TypeScript (`tsx` `^4.21.0` in dev) | Stateless REST API exported from `server/app.ts` and wrapped by `api/index.ts` for Vercel |
| **AI Integration** | `@google/genai` `^2.4.0` (Google Gemini API) | Structured JSON extraction via `ai.interactions.create` with `store: false` |
| **Validation & Rules** | `zod` `^4.6.7`, custom TypeScript rules (`server/rules.ts`, `src/lib/*`) | Strict request/response/draft schemas, verbatim quote verification, vague-term and conflict rules |
| **Tooling, Testing & Hosting** | Bun (`1.4.5` in CI, `bun.lock`), ESLint `^10.17.0`, `@playwright/test` `1.66.1`, `tsx` `^4.21.0`, static security & prod verification scripts, GitHub Actions, Vercel | Type checking, static security scanning, 7 Node/`tsx` suites, Playwright E2E config, CI pipeline, and serverless deployment |

### Active Gemini Models

In `server/gemini.ts`, candidate models are tried in this order:

1. `GEMINI_MODEL` environment override (only if it matches `/^gemini-[a-z0-9][a-z0-9._-]{1,60}$/i`).
2. `gemini-3.5-flash-lite` (default).
3. `gemini-3.1-flash-lite` (fallback on model-rejection errors such as HTTP 404 or unsupported model).
4. `gemini-helium` (second fallback on model-rejection errors).

Timeouts (25s) and non-JSON transport errors return the rules-only partial review instead of walking the remaining fallback models. To cut real latency without sacrificing quote-evidence accuracy, `server/gemini.ts` sets `thinking_level: "low"` on `/api/review` and `thinking_level: "minimal"` on `/api/followup` and `/api/health`, paired with tightened system prompts and schemas.

---

## Project Structure

Generated from the actual repository tree:

```text
briefready/
├── .github/
│   └── workflows/
│       └── ci.yml                # GitHub Actions CI (Bun 1.4.5 + Node 22: checks & e2e)
├── api/
│   └── index.ts                  # Vercel serverless entry point exporting Express app
├── docs/
│   ├── FEEDBACK_LOG.md           # Structured beta user feedback log
│   └── screenshots/              # Real desktop screenshots (01–16) used in this README
├── public/
│   ├── fonts/                    # Self-hosted .woff2 variable fonts (Hanken Grotesk & Instrument Sans)
│   ├── sample-meeting.wav        # Fictional sample meeting audio
│   ├── theme-init.js             # Pre-paint theme script (keeps CSP script-src clean)
│   └── tutorial.mp4              # 30s walkthrough video (lazy-mounted on Play, preload="none")
├── scripts/
│   ├── security-check.mjs        # Static scan blocking DOM injection sinks, eval, key literals
│   └── verify-prod.mjs           # Post-build CSP, LICENSE, SPA rewrite & bundle budget check
├── server/
│   ├── app.ts                    # Express app, security headers, Origin check, all /api/* routes
│   ├── gemini.ts                 # @google/genai wrapper, random delimiters, model fallback chain
│   ├── rateLimit.ts              # In-memory per-IP sliding window, concurrency & UTC daily cap
│   └── rules.ts                  # Quote locator, vague-term/currency/date scanner, conflict & fallback builders
├── src/
│   ├── components/               # Workspace & shared UI (AnnotatedPaper, NotesRail, BriefPanel,
│   │                             #   AskPanel, ScopePanel, ConflictCard, ReplyComposer,
│   │                             #   OcrQuickCheckCard, OcrSourceModal, OcrDocumentViewer,
│   │                             #   MeetingRecorderModal, MeetingQuickCheckCard, MeetingTranscriptModal,
│   │                             #   ConfirmDialog, ProjectContextBar, ProjectModal, Header, Footer, etc.)
│   ├── landing/                  # Home page storytelling sections, GSAP setup & example JSONs
│   ├── lib/                      # Client logic & shared schemas (evidenceVerify, ocrClient, ocrStore,
│   │                             #   ocrValidation, meetingClient, meetingStore, meetingValidation,
│   │                             #   onlineMeetingAudio, reviewDraftStore, reviewTaskRegistry,
│   │                             #   askBuilder, briefBuilder, conflicts, fileExtract, followup,
│   │                             #   projectSchemas, projectStore, routeTransition, schemas,
│   │                             #   scopeBuilder, siteConfig, theme, topics, workspaceState)
│   ├── pages/                    # Lazy-loaded pages (Projects, Organizers, About, Contact, Privacy, Terms, Auth, NotFound)
│   ├── workers/
│   │   └── docxExtract.worker.ts # Web Worker for DOCX extraction via mammoth
│   ├── types/
│   │   ├── meeting.ts            # Meeting recording, segment & source location types
│   │   ├── ocr.ts                # OCR page, line, file & source location types
│   │   ├── project.ts            # Project, review history & JSON export bundle types
│   │   └── review.ts             # Shared TypeScript interfaces, evidence labels & sample requests
│   ├── App.tsx                   # Root state, per-review persistence & History API routing
│   ├── index.css                 # Tailwind v4 imports, semantic light/dark tokens & transitions
│   └── main.tsx                  # React entry point
├── tests/
│   ├── auth.test.ts              # Local auth hashing & lockout unit tests (8 tests)
│   ├── evidence-verification.test.ts # Quote verification & label unit tests (10 tests)
│   ├── ocr.test.ts               # OCR magic-byte, 3 MB/413 & schema tests (9 tests)
│   ├── meeting.test.ts           # Audio validation, online meeting, 3 MB/413 & health tests (8 tests)
│   ├── requirement-reasoning.test.ts # Conflict, vague-word, deadline & question rules tests (33 tests)
│   ├── navigation-state.test.ts  # Routing, draft isolation & task registry tests (6 tests)
│   ├── smoke.test.ts             # API smoke, feedback & regression tests (11 tests)
│   └── e2e/
│       └── app.spec.ts           # Playwright browser E2E tests (6 desktop + 6 mobile)
├── .env.example                  # Documented environment variable placeholders (no secrets)
├── bun.lock                      # Committed Bun lockfile (lockfileVersion 2)
├── eslint.config.mjs             # ESLint security rules for JS/MJS files
├── index.html                    # HTML shell, metadata & self-hosted .woff2 font preloads
├── package.json                  # Project metadata (briefready), dependencies & scripts
├── playwright.config.ts          # Playwright E2E configuration (desktop + mobile)
├── SECURITY.md                   # Security controls and operator notes
├── server.ts                     # Local dev / standalone Node server mounting Vite middleware
├── tsconfig.json                 # TypeScript configuration
├── vercel.json                   # Vercel Vite preset, /api rewrite, SPA fallback & 60s maxDuration
└── vite.config.ts                # Vite configuration (sourcemap: false in production)
```

---

## Getting Started

### Prerequisites

- **Node.js** 20 or newer for development, builds, and Vercel deployment (`engines.node: ">=20"` in `package.json`). Running `bun run start` / `npm run start` (`node server.ts` directly) requires Node.js `22.18+` / `23.6+` native TypeScript type-stripping (verified on Node.js `v22.24.0`; CI uses Node `22`).
- **Package manager:** **Bun** (`bun.lock` is the sole committed lockfile; there is no `package-lock.json`). CI uses `bun install --frozen-lockfile` on Bun `1.4.5`.
- A **Google Gemini API key** (optional for running the rules-only fallback and all unit/integration tests; required for live AI reviews, OCR, and audio transcription).

### 1. Clone and install

```bash
git clone https://github.com/drono243/briefready.git
cd briefready
bun install --frozen-lockfile
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in your server-side key:

```bash
cp .env.example .env
```

Never commit `.env` or expose `GEMINI_API_KEY` with a `VITE_` prefix.

### 3. Run locally

```bash
bun run dev
```

Starts `tsx server.ts` on `http://localhost:3000` (with Vite middleware mounted in development).

### 4. Build, test, and run checks

```bash
bun run lint                         # TypeScript type-check (tsc --noEmit)
bun run lint:security                # ESLint + scripts/security-check.mjs static security scan
bun run test                         # All 7 Node/tsx unit & integration suites
bun run test:smoke                   # Smoke & regression suite only
NODE_ENV=production bun run build    # Production Vite build into dist/
bun run verify:prod                  # CSP, LICENSE, SPA rewrite & bundle budget check
bunx playwright install chromium     # One-time Chromium download for E2E tests
bun run test:e2e                     # Playwright E2E suite (desktop + mobile)
bun run preview                      # Preview the built dist/ bundle via Vite
bun run start                        # Run production Express server (node server.ts)
bun run clean                        # Remove dist/ and server.js
```

> **Note:** `bun run start` runs `node server.ts` directly (requires Node.js `22.18+` / `23.6+`). On Vercel, `api/index.ts` serves `/api/*` while `vercel.json` serves static assets from `dist/` and rewrites non-API routes to `/index.html`.

---

## Environment Variables

### Server-side variables

These variables are read strictly on the server (`server/app.ts`, `server/gemini.ts`, `server/rateLimit.ts`, `server.ts`) and are never exposed to client code:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Yes (for AI review) | None | Server-side API key used by `@google/genai`. If unset, the server logs `GEMINI_API_KEY missing` and returns rules-only partial reviews. |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Optional model override tried before the built-in fallback list. Must match `/^gemini-[a-z0-9][a-z0-9._-]{1,60}$/i`. |
| `PORT` | No | `3000` | Port used by `server.ts` when running outside Vercel serverless functions. |
| `ALLOWED_ORIGINS` | No | Empty | Optional comma-separated list of extra allowed `Origin` URLs for `/api/*` requests. |
| `DAILY_REVIEW_CAP` | No | `1500` | Global daily cap across a single server instance (resets at UTC midnight). |
| `APP_URL` | No | Empty | Hosted application URL added to the allowed origins list when set. |
| `DIAG_TOKEN` | No | Empty | Optional temporary secret for `GET /api/diag`. Leave empty in normal use (`404` when unset). |
| `FEEDBACK_WEBHOOK_URL` | No | Empty | Optional HTTPS webhook URL receiving `/contact` quick feedback submissions (`POST /api/feedback`). |
| `SENTRY_DSN` | No | Empty | Optional server-side Sentry DSN for PII-scrubbed 500 error reports. |

### Public client-side variables (`VITE_*`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VITE_SUPPORT_EMAIL` | No | Empty | Optional public support inbox embedded at Vite build time (`src/lib/siteConfig.ts`) for `/contact`, `/privacy`, and `/terms`. When unset or invalid, direct email links are omitted and `/contact` displays a notice that support email is not configured. |
| `VITE_SENTRY_DSN` | No | Empty | Optional browser-side Sentry DSN for ErrorBoundary and runtime errors (allow matching origin in CSP `connect-src` when set). |
| `VITE_ANALYTICS_ENDPOINT` | No | Empty | Optional privacy-safe HTTPS endpoint receiving anonymous event names. |
| `VITE_PLAUSIBLE_DOMAIN` | No | Empty | Optional Plausible domain for cookieless anonymous analytics. |

On Vercel, configure `GEMINI_API_KEY` (and optionally `VITE_SUPPORT_EMAIL` set to a real, monitored inbox) in **Project Settings -> Environment Variables**, then trigger a fresh deployment so Vite embeds `VITE_*` values into the client build.

---

## API Documentation

All API routes are defined in `server/app.ts`, attach `X-Request-Id` and `Cache-Control: no-store`, reject disallowed `Origin` headers with `403`, and return JSON `404` for unknown `/api/*` paths.

### `GET /api/config`

Returns the active configured model names (no secrets).

- **Response (`200`):** `{ "reviewModel": "gemini-3.5-flash-lite", "fileModel": "gemini-helium" }`
- **Note:** `fileModel` is retained as a legacy field; file reading now runs strictly in the browser.

### `GET /api/health`

Checks Gemini connectivity using the candidate model chain. Rate-limited to `10` requests/min per IP. Returns `503` when `GEMINI_API_KEY` is missing or Gemini is unavailable.

- **Response (`200` / `503`):**
  - Production: `{ "ok": true }` or `{ "ok": false }`
  - Development: `{ "ok": boolean, "model": string | null, "errorCode": string | null }`
- **Errors:** `429` when rate-limited.

### `GET /api/diag`

Temporary diagnostic endpoint for deployment checks.

- **Headers:** `x-diag-token` matching `DIAG_TOKEN`.
- **Response (`200`):** `{ "keyPresent": boolean, "model": string, "nodeVersion": string, "region": string | null }`
- **Errors:** `404` if `DIAG_TOKEN` is unset, `403` on token mismatch.

### `POST /api/review`

Runs the full review pipeline on a single client request.

- **Content-Type:** `application/json` (`415` otherwise) · **Body cap:** `64 KB` (`413` otherwise)
- **Request body (strict Zod schema):**
  ```json
  { "text": "Hi! Need a modern website for my bakery..." }
  ```
- **Limits:** `20` to `12,000` characters after trimming and NFC normalization.
- **Response (`200`):** `ReviewResult` containing `requestText`, `items[]` (with verified `start`/`end` offsets), `questions[]`, `conflicts[]`, `partial`, and optional `partialReason`.
- **Errors:** `400` (`INVALID_BODY`, `INVALID_JSON`, `EMPTY`, `TOO_SHORT`, `TOO_LONG`, `INVALID_INPUT`), `403` (`ORIGIN_FORBIDDEN`), `413` (`BODY_TOO_LARGE`), `415` (`UNSUPPORTED_MEDIA_TYPE`), `429` (`RATE_LIMITED`, `CONCURRENT_LIMIT`, `DAILY_LIMIT`), `500` (`SERVER_ERROR`).

### `POST /api/followup`

Compares one new client reply against the existing brief items and prior replies.

- **Content-Type:** `application/json` · **Body cap:** `128 KB`
- **Request body (strict Zod schema):**
  ```json
  {
    "originalText": "...",
    "newText": "...",
    "items": [{ "id": "...", "topic": "budget", "status": "unclear", "label": "...", "quote": "...", "sourceId": "request" }],
    "replies": ["..."]
  }
  ```
- **Limits:** `newText` up to `6,000` characters, max `6` prior replies, max `60` compact items. Rate units scale per `6,000` total characters.
- **Response (`200`):** `{ updates[], newItems[], conflicts[], droppedCount, partial, partialReason? }`.
- **Errors:** Same status codes as `/api/review`, plus `400` (`TOO_MANY_REPLIES`).

### `POST /api/scope-check`

Checks a new client message against a locked scope version.

- **Content-Type:** `application/json` · **Body cap:** `64 KB`
- **Request body (strict Zod schema):**
  ```json
  {
    "newText": "...",
    "lockedItems": [{ "id": "...", "label": "...", "topic": "pages", "quote": "...", "sourceId": "request" }]
  }
  ```
- **Limits:** `newText` up to `6,000` characters, max `60` locked items. Rate units scale per `6,000` total characters.
- **Response (`200`):** `{ items[], droppedCount, partial, partialReason? }` where each item carries verdict `inside`, `new`, `changes`, or `unclear`.
- **Errors:** Same status codes as `/api/review`, plus `400` (`NO_LOCKED_SCOPE`).

### `POST /api/ocr`

Extracts text line-by-line from scanned PDFs and images using Gemini.

- **Content-Type:** `application/json` · **Body cap:** `4.2 MB` (base64 framing for max **3 MB** file, safely under Vercel's **4.5 MB** limit)
- **Request body (strict Zod schema):** `{ fileName, mimeType: "application/pdf" | "image/jpeg" | "image/png", dataBase64 }`
- **Validation:** Verifies file magic bytes (never trusts extensions alone), rejects empty/oversized/corrupt files and password-protected PDFs (`422`), and treats document contents strictly as data.
- **Response (`200`):** `{ pages: [{ page, lines: [{ text, uncertain, note? }] }], modelUsed }`.
- **Errors:** `400` (`INVALID_BODY`, `INVALID_BASE64`, `EMPTY`, `CORRUPT`), `403`, `413` (`TOO_LARGE`), `415` (`UNSUPPORTED_TYPE`), `422` (`PASSWORD_PROTECTED`), `429`, `500`.

### `POST /api/transcribe`

Transcribes consented meeting audio into speaker-diarized, timestamped segments using Gemini.

- **Content-Type:** `application/json` · **Body cap:** `4.2 MB` (base64 framing for max **3 MB** file, safely under Vercel's **4.5 MB** limit)
- **Request body (strict Zod schema):** `{ fileName, mimeType: "audio/mpeg" | "audio/wav" | "audio/mp4" | "audio/webm" | "video/mp4", dataBase64, consentConfirmed: true, durationSec? }`
- **Validation:** Requires `consentConfirmed: true` (`400 CONSENT_REQUIRED`), verifies audio magic bytes, rejects silent WAV recordings (`400 SILENT_OR_UNREADABLE`), caps duration at **10 minutes** and size at **3 MB** (inline within Vercel's **4.5 MB** limit; live/online capture records at **32 kbps** and auto-stops before **3 MB**).
- **Response (`200`):** `{ segments: [{ start, end, speaker, text, uncertain, note? }], modelUsed }`.
- **Errors:** `400` (`CONSENT_REQUIRED`, `INVALID_BODY`, `EMPTY`, `CORRUPT`, `SILENT_OR_UNREADABLE`), `403`, `413` (`TOO_LARGE`), `415` (`UNSUPPORTED_TYPE`), `429`, `500`.

### `POST /api/feedback`

Submits structured beta feedback from the `/contact` page (logs structured JSON and optionally forwards to `FEEDBACK_WEBHOOK_URL` if set). Rate-limited to `5` requests/hour per IP.

- **Content-Type:** `application/json` · **Body cap:** `64 KB`
- **Request body (strict Zod schema):**
  ```json
  { "category": "bug" | "feature" | "reasoning" | "other", "message": "10–1000 chars", "role": "optional", "rating": 1..5, "route": "optional" }
  ```
- **Response (`200`):** `{ "ok": true, "id": "<requestId>", "delivery": "webhook" | "log" }`.
- **Errors:** `400` (`INVALID_BODY`, `TOO_SHORT`), `403`, `413`, `415`, `429` (`RATE_LIMITED`).

---

## Security and Privacy

Full operator details are documented in [SECURITY.md](SECURITY.md). Summary of controls verified in code:

- **API key isolation:** `GEMINI_API_KEY` is read strictly on the server from `process.env`. Production source maps are disabled (`sourcemap: false`), and no secrets are sent to the browser.
- **Optional local-only accounts, no server database:** There is no server-side login system or database persisting accounts, client requests, file names, or generated briefs. Optional accounts stay strictly in browser IndexedDB (`briefready_auth_db`) with WebCrypto PBKDF2-SHA256 hashing and zero auth network calls.
- **Browser-local files, projects & backups:** Uploaded documents are parsed locally in the browser (`pdfjs-dist` runs in a dedicated worker with `isEvalSupported: false`, `enableXfa: false`, `disableFontFace: true`; DOCX archives are inspected for `word/document.xml` and a `50 MB` uncompressed cap). Projects and review histories are stored locally in browser **IndexedDB** (`briefready_projects_db`) with no automatic cloud sync, can be exported/imported as Zod-validated JSON backups (IDs are remapped on import), and unsubmitted intake drafts use `localStorage` (`<= 400 KB`, `7` days, Zod-validated on load).
- **Prompt-injection mitigations:** Each model call wraps untrusted client text inside a random per-call delimiter (`UNTRUSTED_<24-hex>`), runs with `store: false`, no tools, and no URL access, and validates all model JSON output with strict Zod schemas.
- **Origin, size, CSP, and rate limits:** Foreign `Origin` headers receive `403` (no wildcard CORS). Production CSP restricts both `style-src` and `font-src` strictly to `'self'` (no external Google Fonts origins). JSON bodies are capped (`64 KB` default including `/api/review`, `/api/scope-check`, and `/api/feedback`; `128 KB` on `/api/followup`; `4.2 MB` on `/api/ocr` and `/api/transcribe` for base64 framing of max `3 MB` files). In-memory sliding windows enforce **12 req/min**, **60 req/hr**, **2 concurrent per IP**, and `DAILY_REVIEW_CAP` (default `1,500`/UTC day) per server instance (`10 req/min` on `/api/health`, `5 req/hr` on `/api/feedback`).
- **Privacy-safe logging & safe rendering:** Logs record only `requestId`, `route`, `status`, `durationMs`, `inputLength`, truncated SHA-256 `ipHash`, and `errorClass`. User and model text render exclusively via React text nodes (enforced by `scripts/security-check.mjs`).
- **Dependency audit:** `bun audit` checked `360` packages in this workspace with `0` known vulnerabilities reported.
- **Known limitations:** In-memory rate limits reset on restart and are not shared across serverless instances. LLM outputs are probabilistic and should always be reviewed before sending to a client. These controls reduce risk but do not constitute a formal security certification or absolute guarantee.

---

## Testing & Feedback Evidence

BriefReady uses **7 Node/`tsx` unit & integration test suites** (no `GEMINI_API_KEY` required) and **Playwright E2E tests** (`@playwright/test` `1.66.1`, configured in `playwright.config.ts` and `tests/e2e/app.spec.ts`), wired into **GitHub Actions** (`.github/workflows/ci.yml`) on **Bun `1.4.5`** + **Node.js `22`**.

### Automated Checks (Verified Locally Without `GEMINI_API_KEY`)

| Command | What it verifies | Local result |
| --- | --- | --- |
| `bun install --frozen-lockfile` | Reproducible install matching committed `bun.lock` | Passed |
| `bun run lint` | TypeScript compilation check (`tsc --noEmit`) | Passed (0 errors) |
| `bun run lint:security` | ESLint on `public/theme-init.js`, `scripts/security-check.mjs`, `eslint.config.mjs`, plus static scan across `src/`, `server/`, `api/`, `server.ts`, and `public/` | Passed |
| `bun run test` | Runs 7 unit/integration suites: `auth` (`8/8`), `evidence-verification` (`10/10`), `ocr` (`9/9`), `meeting` (`8/8`, including missing-key `503` health check), `requirement-reasoning` (`33/33`), `navigation-state` (`6/6`), and `smoke` (`11/11`) | Passed (**85/85**, 0 failed) |
| `NODE_ENV=production bun run build && bun run verify:prod` | Production Vite build (`2752` modules, `2.71s`), CSP/inline-script check, LICENSE & SPA rewrite check, and gzipped bundle budgets | Passed (`Entry chunk: 43.98 KB gz` / budget `60 KB`; `Auth chunk group: 9.26 KB gz` / budget `15 KB`) |
| `bun audit` | Dependency vulnerability scan against `bun.lock` (`360` packages) | Passed (`0` vulnerabilities) |

### Playwright E2E Suite & GitHub Actions CI Status

| Suite / Job | Scope | Current status |
| --- | --- | --- |
| `bun run test:e2e` (`tests/e2e/app.spec.ts`) | `12` browser tests (`6` desktop `1280x860` + `6` mobile `390x844`): home load, zero console errors, zero external font requests, lazy `/tutorial.mp4` video loading, Explore/Menu navigation & For organizers, demo login/profile menu/sign-out with zero auth network calls, `/contact` feedback, meeting banner/recorder bounds, opaque mobile drawer, zero static-route splash flash, and `/organizers` section `01` reveal & sidebar highlight | 12/12 verified locally (headless Chromium); GitHub Actions CI passing on main |
| GitHub Actions `checks` & `e2e` (`.github/workflows/ci.yml`) | Runs `bun install --frozen-lockfile`, `lint`, `lint:security`, `test`, production build, `verify:prod`, then installs Chromium and runs `bunx playwright test` | Passing on main |

> **Manual verification note:** Live two-device Google Meet calls (for **Record online meeting** tab-audio + mic capture) and live Gemini-backed accuracy runs require real desktop Chrome/Edge hardware and a live `GEMINI_API_KEY`.

### Structured User Feedback Log

Real beta submissions can be sent via the `/contact` quick feedback form (`POST /api/feedback`) and tracked in [docs/FEEDBACK_LOG.md](docs/FEEDBACK_LOG.md). No external user-testing responses have been fabricated:

| Date | Tester role | Scenario tested | What worked | Issue / confusion | Change made |
| --- | --- | --- | --- | --- | --- |
| *(Pending)* | *(e.g. freelance designer / peer)* | *(e.g. Contradictory sample or real brief)* | *(To be filled after session)* | *(To be filled after session)* | *(Commit / fix if any)* |

---

## Speed & Performance Engineering

Almost no hackathon project stops to optimize speed. Most stop once features work—leaving behind external font round-trips, eager multi-megabyte video downloads, dozens of tiny icon requests, splash flashes on static pages, bloated AI prompts, and main-thread parsing stalls. When a freelancer opens a client message on a phone between calls, those hidden delays add up.

**Our engineering philosophy:** *Load what is needed. Process what is necessary. Render what matters. Cut every hidden wait.*

Inspired by how game engines stream only what sits inside the player's current view, BriefReady applies four concrete practices across the stack:

1. **Load on demand:** `WorkspaceView`, `Organizers`, `LandingSections`, `gsapSetup`, `pdfjs-dist` (`444.09 kB` / `133.43 kB gz`), and `mammoth` (`306.73 kB` / `94.28 kB gz`) stay off the initial homepage path. All `lucide-react` icons consolidate into one shared chunk (`32.11 KiB` raw / `10.93 KiB gz`), cutting preloaded JS files from `10` to `7`.
2. **Eliminate hidden network & UI waits:** **Hanken Grotesk** (`34,704 B`) and **Instrument Sans** (`30,092 B`) are self-hosted in `public/fonts/` with `<link rel="preload">` and `font-display: swap`—**0 external Google Fonts requests** and CSP tightened to `'self'`. The `8.00 MB` walkthrough video (`public/tutorial.mp4`) renders as a lightweight 16:9 Play card and only mounts `<video preload="none">` after you click Play (**0 eager/aborted MP4 requests** on load). Static routes (`/pricing`, `/contact`, `/about`, `/terms`, `/organizers`) render directly into the canvas without flashing `"Preparing your workspace..."`.
3. **Render intelligently & keep the main thread free:** DOCX validation and extraction run in a dedicated Web Worker (`docxExtract.worker.ts`), editing state is localized with memoized panels and debounced IndexedDB writes, and above-the-fold sections on `/organizers` render immediately at `opacity: 1`.
4. **Cut real & perceived AI latency:** `server/gemini.ts` sets `thinking_level: "low"` on `/api/review` and `"minimal"` on `/api/followup` and `/api/health`, tightens system prompts and JSON schemas, and shows clear staged progress labels (`Reading request...` → `Matching exact quotes...` → `Checking quote blockers...`) instead of a static spinner.

### Measured Production Build Progression

| Metric | Original (Round 1) | First Split Milestone | Current Full Build (incl. OCR, Meetings, Tutorial & Self-Hosted Fonts) |
| --- | --- | --- | --- |
| Preloaded initial JS (raw) | `644.2 KB` (1 bundle) | `320.06 KB` (`-50.3%`) | `402.34 KiB` (`7` files, `-37.5%` vs original) |
| Preloaded initial JS (gzip) | Not measured | `99.13 KB` | `121.96 KiB` |
| Entry chunk (gzip) | Bundled | — | `43.98 KB gz` (budget `60 KB`) |
| Auth chunk group (gzip) | Bundled | — | `9.26 KB gz` (budget `15 KB`) |
| Preloaded CSS (`1` file) | — | — | `87.98 KiB` raw / `16.44 KiB` gzip |
| External Google Fonts requests | `2` origins + CSS | `2` origins + CSS | **`0`** (self-hosted `.woff2`) |
| Eager `/tutorial.mp4` requests | — | — | **`0`** (lazy Play-click mount, `preload="none"`) |

> **Honest note:** Bundle byte reductions improve download cost, not every real-world latency factor (device CPU, network conditions, and live Gemini API response times still apply). Lighthouse scores and real-device lab benchmarks were not run in this container and are not estimated.

---

## Round 1 vs Current Implementation

| Area | Round 1 Plan | Current Implementation |
| --- | --- | --- |
| **Stack & Hosting** | Planned Next.js + TypeScript | React 19 + Vite + Express serverless API (`api/index.ts`) on Vercel |
| **Input & Files** | Pasted text only | Pasted text, browser-local text docs (PDF <= 30 pages, DOCX, TXT, MD <= 5 MB), scanned PDF/JPG/PNG OCR (<= 3 MB via `POST /api/ocr`), and consented meeting audio (in-person mic, Chrome/Edge online tab audio + mic at 32 kbps, or audio upload <= 3 MB / 10 min via `POST /api/transcribe`) |
| **Models & Fallback** | Single model named (`gemini-3.5-flash-lite`) | `gemini-3.5-flash-lite` default -> `gemini-3.1-flash-lite` -> `gemini-helium` (with optional `GEMINI_MODEL` override, `thinking_level: "low"`/`"minimal"`, and rules-only fallback) |
| **Evidence Gate** | Drop unquoted items | Code-verified labels (`Direct quote`, `Paraphrase`, `Assumption`, `Uncertain`, `Unsupported`, `Unverified`), exact quote/offset matching, and downgrading vague/unverified items to **Unclear** |
| **Workflow Beyond Single Review** | One-shot request review | Follow-up reply comparisons (with approval & exclusion reconciliation), three-layer conflict warnings, versioned scope lock & change checks, walkthrough video tutorial, per-review URLs & IndexedDB draft autosave, and multi-project IndexedDB history with JSON export/import |
| **Performance (Measured Build)** | Single `644.2 KB` bundle | Code-split build (`7` preloaded JS chunks: `402.34 KiB` raw / `121.96 KiB` gzip; `1` CSS file: `87.98 KiB` raw / `16.44 KiB` gzip). `verify:prod` reports `Entry chunk: 43.98 KB gz` (budget `60 KB`) and `Auth chunk group: 9.26 KB gz` (budget `15 KB`), plus `0` external font requests and `0` eager `/tutorial.mp4` requests. Lighthouse scores have not been measured in this container. |
| **Testing & CI** | Planned Vitest & Playwright | 7 automated Node/`tsx` suites (`85/85` passing locally without `GEMINI_API_KEY`) + Playwright E2E (`@playwright/test@1.66.1`, `12` browser tests in `tests/e2e/app.spec.ts`: `6` desktop + `6` mobile, run in GitHub Actions CI and verified locally) + GitHub Actions CI (`.github/workflows/ci.yml` on Bun `1.4.5` & Node `22`) |

## Roadmap

### Three core workflow improvements delivered (beyond the initial single-request brief)

1. **Client Reply Updates (`POST /api/followup`, `ReplyComposer`, `SuggestedChangesCard`):** Compare up to 6 client follow-up replies against existing items and approve or skip each suggested change before modifying the brief.
2. **Conflict Warnings (`src/lib/conflicts.ts`, `ConflictCard`):** Three-layer detection (scope, value, and exclusion rules plus model-reported pairs) that quotes both conflicting statements side by side without picking a side.
3. **Scope Lock & Change Check (`POST /api/scope-check`, `ScopePanel`):** Lock Confirmed requirements into versioned snapshots (up to 5) and classify new client asks as `inside`, `new`, `changes`, or `unclear`.

*Additional implemented capability:* **Multi-Project Management & Review History** (`/projects`, `src/lib/projectStore.ts`, `ProjectContextBar`) lets freelancers keep independent client projects, versioned review histories, read-only past snapshots, and Zod-validated JSON export/import backups locally in browser IndexedDB.

### Round 3 capabilities delivered

1. **Evidence Verification (`src/lib/evidenceVerify.ts`, `server/rules.ts`):** Distinguishes `direct_quote`, `paraphrase`, and `assumption` in structured JSON, verifies every `exactText` in code against the stated source, maps exact character offsets, strips quote styling on unverified text, and displays explicit labels (**Direct quote**, **Paraphrase**, **Assumption**, **Uncertain**, **Unsupported**, **Unverified**).
2. **Scanned PDF & Image Support / OCR (`POST /api/ocr`, `OcrQuickCheckCard`, `OcrSourceModal`):** Supports scanned PDF, JPG, and PNG up to **3 MB** (fits Vercel's **4.5 MB** body limit after base64) in one unified upload flow alongside local DOCX/TXT/MD, with automatic extraction, compact Quick check for uncertain lines, View in source highlighting, clear `413` error handling, and Edit text and re-analyse.
3. **Meeting-to-Review (`POST /api/transcribe`, `MeetingRecorderModal`, `onlineMeetingAudio.ts`, `MeetingQuickCheckCard`):** Supports in-person recording, **Record online meeting** (desktop Chrome/Edge tab audio + mic via Web Audio API), and audio upload (`MP3`, `WAV`, `M4A`, `WEBM`, `MP4`, max **3 MB** / **10 min**, recorded at **32 kbps** with auto-stop before **3 MB**) with mandatory participant consent, Quick check with speaker renaming, timestamped playback links, clear `413` handling, and conflict detection.

### Remaining planned / longer-term possibilities (not implemented)

- Hindi, Hinglish, and additional regional language tuning (such as Gujarati)
- Cloud accounts with sync across devices and cross-device history
- Client approval links, estimate/invoice drafts, Gmail and WhatsApp imports, and reusable project templates

## Team & Solo Contribution

- **Team Name:** `iflixeditor`
- **Member (Solo):** **Ruturaj Raju Kulkarni** — Team Leader & Solo Developer
- **Contributions:** Problem definition, Round 1 research and evidence gathering, 12-topic decision checklist and quote-verification specification, product design direction, code review and debugging of AI-assisted implementation, manual testing, security/documentation review, and Vercel deployment configuration.

## Datasets, Templates & AI-Assisted Development Disclosure

- **Datasets:** No external training, fine-tuning, or evaluation dataset is used. BriefReady ships with 3 synthetic sample client requests (`src/types/review.ts`) and links to public Round 1 reference discussions on `/organizers`.
- **Templates / Boilerplate:** Bootstrapped from a standard React + Vite + TypeScript web starter in Google AI Studio build mode (no pre-built brief-review codebase reused).
- **Building BriefReady (AI assistance):** Built by **Ruturaj Raju Kulkarni (`iflixeditor`, solo)** using AI coding assistance, including Google AI Studio's build mode. Product requirements, decision topics, verification rules, testing priorities, and deployment decisions were directed and reviewed by the author; most implementation code was drafted with AI assistance and then edited and checked by the author.
- **Running BriefReady (runtime AI):** At runtime, the review, follow-up, and scope-check endpoints call the **Google Gemini API** (`@google/genai`) solely to extract structured candidate items inside strict JSON schemas, which server-side deterministic rules (`server/rules.ts`) verify verbatim before returning results.

---

## Contributing

1. Fork the repository on GitHub.
2. Create a feature branch (`git checkout -b feat/your-change`).
3. Make your changes and keep edits focused.
4. Run validation checks before opening a PR:
   ```bash
   bun run lint
   bun run lint:security
   bun run test
   NODE_ENV=production bun run build
   bun run verify:prod
   ```
5. Open a pull request describing what changed and how you verified it.

---

## License and Credits

- **License:** [MIT License](LICENSE) (`Copyright (c) 2026 Ruturaj Raju Kulkarni (iflixeditor)`).
- **Built with:** [React](https://react.dev/), [Vite](https://vite.dev/), [Tailwind CSS](https://tailwindcss.com/), [Express](https://expressjs.com/), [Zod](https://zod.dev/), [PDF.js](https://mozilla.github.io/pdf.js/), [Mammoth](https://github.com/mwilliamson/mammoth.js), [Lucide](https://lucide.dev/), [GSAP](https://gsap.com/), [Paper Shaders](https://paper.design/), and the [Google Gemini API](https://ai.google.dev/) via `@google/genai`.
- **Fonts:** Hanken Grotesk (headings) and Instrument Sans (body, UI, and tabular numbers, weights 400, 500, and 600), self-hosted as local `.woff2` variable fonts in `public/fonts/` with `font-display: swap` and zero external font requests.
- **Hosting:** Vercel.
- **Note:** This project is independent and is not affiliated with or endorsed by Google, Vercel, or any listed library maintainer.
