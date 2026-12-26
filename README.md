<div align="center">

# BriefReady

**Turn unclear client requests into clear, actionable project briefs.**

Paste a client message or drop a local document. BriefReady sorts every statement into **Confirmed**, **Unclear**, or **Missing** using exact quotes from the client's own text, then builds an editable brief, a deliverables checklist, and prioritised questions to send back before you quote.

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

All screenshots below were captured directly from the running BriefReady application in headless Chromium (`1280x860`) during a live **Gemini-powered** session (`gemini-3.5-flash-lite`, `GET /api/health` -> `200 OK`, zero console or page errors).

### 1. Request Intake

<p align="center">
  <img src="docs/screenshots/01-intake.png" alt="BriefReady request intake screen with text area, Upload file button, example annotation preview, My Projects navigation, and three sample requests" width="100%" />
</p>

*Paste a client message (20 to 12,000 characters), load a local PDF/DOCX/TXT/MD file, or start with one of the three built-in samples (*Very vague*, *Partly clear*, *Contradictory*).*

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

- **Requirement classification:** Sorts every extracted point into **Confirmed**, **Unclear**, or **Missing** across 12 fixed decision topics (`goal`, `audience`, `pages`, `features`, `content`, `assets`, `timeline`, `budget`, `hosting`, `maintenance`, `approval`, `definition of done`).
- **Evidence-backed extraction:** Each Confirmed or Unclear item keeps a verbatim client quote and links back to the original text with character offsets. Users can also select any phrase on the paper to add manual Confirmed or Unclear marks.
- **Exact quote verification:** The server ignores model-supplied offsets and searches for each quote verbatim in the source text (`locateQuoteInText`). Confirmed items whose quote cannot be located, exceeds 15 words, or contains a flagged vague term are automatically downgraded to **Unclear**.
- **Vague wording detection:** Deterministic rules run on every request to catch subjective terms, budgets without a currency, and holiday/relative/month dates without a year.
- **Missing decision detection:** Absent topics from the 12-item checklist are added explicitly as **Missing** items with `quote: null` and plain-language reasons.
- **Conflict warnings:** Three-layer conflict detection (deterministic scope/value/exclusion rules plus model-reported pairs) highlights statements that pull against each other, quotes both sides, and adds a neutral clarification question without picking a side.
- **Editable project brief:** Generated client-side strictly from **Confirmed** items with zero model calls. Sections with no confirmed evidence display `To be confirmed`. Supports inline edits, reset-to-confirmed, copy as Markdown, copy as plain text, and `.md` file download.
- **Deliverables checklist:** Checkable, editable, addable, and removable list derived from Confirmed items and reconciled automatically when notes change.
- **Prioritised client questions:** Sorted by priority (P1, P2, P3), pre-selected up to 7 questions by default, editable inline, with live **Chat** and **Email** message previews.
- **Follow-up reply updates:** Paste up to 6 client replies (up to 6,000 characters each) via `POST /api/followup`. Proposed status updates and new items require explicit user approval before modifying the brief, with per-item change history.
- **Scope lock & change check:** Lock Confirmed points into versioned snapshots (up to 5 versions) inside the **Scope** tab, build an agreement message for Chat or Email, and check new client requests (up to 6,000 characters) against the locked scope via `POST /api/scope-check`.
- **Browser-local document extraction:** Read `.pdf` (up to 30 pages), `.docx`, `.txt`, and `.md` files up to **5 MB** entirely in the browser using `pdfjs-dist` (module worker) and `mammoth` (dedicated `src/workers/docxExtract.worker.ts` module worker with main-thread fallback). Raw files are never uploaded; only extracted text is sent for review.
- **Multi-project management & review history:** Organize separate client projects on the `/projects` (**My Projects**) dashboard with create, rename/edit, archive/restore, delete (with confirmation), search, filter (**Active / Archived / All**), and sort (**Recently updated / Recently created**). Each new review inside a project appends a new version (`Review #N`) without overwriting prior reviews; older reviews can be reopened in read-only mode to inspect history.
- **Browser-local persistence & backup export/import:** Projects and versioned review histories are stored locally in your browser's **IndexedDB** (`briefready_projects_db`) and are not automatically synced to any cloud account. Single projects and their full review history can be exported as versioned JSON backups (`schemaVersion: 1`) and re-imported with Zod validation and remapped IDs. Legacy `localStorage` workspace drafts (`briefready_workspace_draft_v1`) migrate non-destructively once into IndexedDB; unsubmitted intake drafts fall back to `localStorage` (up to **400 KB**, **7 days**).
- **Optional local browser accounts (`/signup`, `/login`):** Create or log in to an optional local-only account stored in browser **IndexedDB** (`briefready_auth_db`) with WebCrypto **PBKDF2-SHA256** (`600,000` iterations) and a built-in demo account. There are zero server calls for auth, and every feature remains fully usable without signing in.
- **Light & dark themes + supporting pages:** Semantic CSS tokens power both themes, with lazy-loaded `/projects`, `/organizers`, `/about`, `/contact`, `/privacy`, `/terms`, `/signup`, and `/login` pages accessible from the navbar and footer.

---

## How It Works

```mermaid
flowchart LR
    A["Client Request<br/>(paste or local file text)"] --> B["Input Validation<br/>(Zod, sanitize, length & rate limits)"]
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
        IDB[("IndexedDB + localStorage<br/>(projects, review history, JSON export/import,<br/>intake draft <= 400 KB, theme)")]
    end

    subgraph Server["Express API (server/app.ts / Vercel api/index.ts)"]
        MW["Security Middleware<br/>(Origin check, JSON cap, Rate limit, Zod)"]
        Routes["API Routes<br/>(/api/review, /api/followup, /api/scope-check,<br/>/api/config, /api/health, /api/diag)"]
        Verify["Verification & Rules Engine<br/>(server/rules.ts)"]
        GeminiWrap["Gemini Client<br/>(server/gemini.ts, random delimiter)"]
    end

    External["Google Gemini API<br/>(@google/genai, store: false)"]

    Extract -- "Extracted plain text only" --> UI
    UI <--> Builders
    UI <--> IDB
    UI -- "POST JSON (same-origin)" --> MW
    MW --> Routes
    Routes --> GeminiWrap
    GeminiWrap -- "Untrusted text inside random delimiter" --> External
    External -- "Structured JSON" --> GeminiWrap
    GeminiWrap --> Verify
    Verify -- "Verified ReviewResult / Proposals / Verdicts" --> UI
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
| **Tooling & Hosting** | ESLint `^10.17.0`, custom security scan script, npm scripts, GitHub, Vercel | Type checking, static security scanning, CI-friendly builds, and serverless deployment |

### Active Gemini Models

In `server/gemini.ts`, candidate models are tried in this order:

1. `GEMINI_MODEL` environment override (only if it matches `/^gemini-[a-z0-9][a-z0-9._-]{1,60}$/i`).
2. `gemini-3.5-flash-lite` (default).
3. `gemini-3.1-flash-lite` (fallback on model-rejection errors such as HTTP 404 or unsupported model).
4. `gemini-helium` (second fallback on model-rejection errors).

Timeouts (25s) and non-JSON transport errors return the rules-only partial review instead of walking the remaining fallback models.

---

## Project Structure

Generated from the actual repository tree:

```text
briefready/
├── api/
│   └── index.ts                  # Vercel serverless entry point exporting Express app
├── docs/
│   └── screenshots/              # Real desktop screenshots used in this README
├── public/
│   └── theme-init.js             # Pre-paint theme script (keeps CSP script-src clean)
├── scripts/
│   └── security-check.mjs        # Static scan blocking DOM injection sinks, eval, key literals
├── server/
│   ├── app.ts                    # Express app, security headers, Origin check, all /api/* routes
│   ├── gemini.ts                 # @google/genai wrapper, random delimiters, model fallback chain
│   ├── rateLimit.ts              # In-memory per-IP sliding window, concurrency & UTC daily cap
│   └── rules.ts                  # Quote locator, vague-term/currency/date scanner, conflict & fallback builders
├── src/
│   ├── components/               # Workspace & shared UI (AnnotatedPaper, NotesRail, BriefPanel,
│   │                             #   AskPanel, ScopePanel, ConflictCard, ReplyComposer,
│   │                             #   SuggestedChangesCard, DropdownMenu, ProjectContextBar,
│   │                             #   ProjectModal, OrganizersSpeedSection, UploadModal, Header, Footer, etc.)
│   ├── landing/                  # Home page storytelling sections, GSAP setup & example JSONs
│   ├── lib/                      # Client logic & shared schemas (apiError, askBuilder, briefBuilder,
│   │                             #   conflicts, docxZip, fileExtract, followup, limits, notesFilter,
│   │                             #   projectSchemas, projectStore, projectUtils, routeTransition,
│   │                             #   schemas, scopeBuilder, scroll, siteConfig, theme, topics,
│   │                             #   workspaceDraft, workspaceState)
│   ├── pages/                    # Lazy-loaded pages (Projects, Organizers, About, Contact, Privacy, Terms, NotFound)
│   ├── workers/
│   │   └── docxExtract.worker.ts # Web Worker for DOCX extraction via mammoth
│   ├── types/
│   │   ├── project.ts            # Project, review history & JSON export bundle types
│   │   └── review.ts             # Shared TypeScript interfaces, limits & sample requests
│   ├── App.tsx                   # Root state, workspace coordination & History API routing
│   ├── index.css                 # Tailwind v4 imports, semantic light/dark tokens & transitions
│   └── main.tsx                  # React entry point
├── .env.example                  # Documented environment variable placeholders (no secrets)
├── eslint.config.mjs             # ESLint security rules for JS/MJS files
├── index.html                    # HTML shell, metadata & Google Fonts links
├── package.json                  # Dependencies and npm scripts
├── SECURITY.md                   # Security controls and operator notes
├── server.ts                     # Local dev / standalone Node server mounting Vite middleware
├── tsconfig.json                 # TypeScript configuration
├── vercel.json                   # Vercel Vite preset, /api rewrite, SPA fallback & 60s maxDuration
└── vite.config.ts                # Vite configuration (sourcemap: false in production)
```

---

## Getting Started

### Prerequisites

- **Node.js** 20 or newer for development, builds, and Vercel deployment (`engines.node: ">=20"` in `package.json`). Running `npm run start` (`node server.ts` directly) requires Node.js `22.18+` / `23.6+` native TypeScript type-stripping (verified on Node.js `v22.24.0` in this workspace).
- **Package manager:** `bun.lock` is the committed lockfile (`bun install` reproduces exact locked versions). `npm install` also works from `package.json` for environments without Bun.
- A **Google Gemini API key** (optional for running the rules-only fallback; required for AI-assisted reviews)

### 1. Clone and install

```bash
git clone https://github.com/drono243/briefready.git
cd briefready
bun install   # Recommended: matches committed bun.lock (npm install also works)
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in your server-side key:

```bash
cp .env.example .env
```

Never commit `.env` or expose `GEMINI_API_KEY` with a `VITE_` prefix.

### 3. Run locally

```bash
npm run dev
```

Starts `tsx server.ts` on `http://localhost:3000` (with Vite middleware mounted in development).

### 4. Build and run checks

```bash
npm run lint           # TypeScript type-check (tsc --noEmit)
npm run lint:security  # ESLint + scripts/security-check.mjs static security scan
npm run build          # Production Vite build into dist/
npm run preview        # Preview the built dist/ bundle via Vite
npm run start          # Run production Express server (node server.ts)
npm run clean          # Remove dist/ and server.js
```

> **Note:** `npm run start` runs `node server.ts` directly (requires Node.js `22.18+` / `23.6+`). On Vercel, `api/index.ts` serves `/api/*` while `vercel.json` serves static assets from `dist/` and rewrites non-API routes to `/index.html`.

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

### Public client-side variable (`VITE_*`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VITE_SUPPORT_EMAIL` | No | Empty | Optional public support inbox embedded at Vite build time (`src/lib/siteConfig.ts`) for `/contact`, `/privacy`, and `/terms`. When unset or invalid, direct email links are omitted and `/contact` displays a notice that support email is not configured. |

On Vercel, configure `GEMINI_API_KEY` (and optionally `VITE_SUPPORT_EMAIL` set to a real, monitored inbox) in **Project Settings -> Environment Variables**, then trigger a fresh deployment so Vite embeds `VITE_SUPPORT_EMAIL` into the client build.

---

## API Documentation

All API routes are defined in `server/app.ts`, attach `X-Request-Id` and `Cache-Control: no-store`, reject disallowed `Origin` headers with `403`, and return JSON `404` for unknown `/api/*` paths.

### `GET /api/config`

Returns the active configured model names (no secrets).

- **Response (`200`):** `{ "reviewModel": "gemini-3.5-flash-lite", "fileModel": "gemini-helium" }`
- **Note:** `fileModel` is retained as a legacy field; file reading now runs strictly in the browser.

### `GET /api/health`

Checks Gemini connectivity using the candidate model chain. Rate-limited to `10` requests/min per IP.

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

---

## Security and Privacy

Full operator details are documented in [SECURITY.md](SECURITY.md). Summary of controls verified in code:

- **API key isolation:** `GEMINI_API_KEY` is read strictly on the server from `process.env`. Production source maps are disabled (`sourcemap: false`), and no secrets are sent to the browser.
- **Optional local-only accounts, no server database:** There is no server-side login system or database persisting accounts, client requests, file names, or generated briefs. Optional accounts stay strictly in browser IndexedDB (`briefready_auth_db`) with WebCrypto PBKDF2-SHA256 hashing and zero auth network calls.
- **Browser-local files, projects & backups:** Uploaded documents are parsed locally in the browser (`pdfjs-dist` runs in a dedicated worker with `isEvalSupported: false`, `enableXfa: false`, `disableFontFace: true`; DOCX archives are inspected for `word/document.xml` and a `50 MB` uncompressed cap). Projects and review histories are stored locally in browser **IndexedDB** (`briefready_projects_db`) with no automatic cloud sync, can be exported/imported as Zod-validated JSON backups (IDs are remapped on import), and unsubmitted intake drafts use `localStorage` (`<= 400 KB`, `7` days, Zod-validated on load).
- **Prompt-injection mitigations:** Each model call wraps untrusted client text inside a random per-call delimiter (`UNTRUSTED_<24-hex>`), runs with `store: false`, no tools, and no URL access, and validates all model JSON output with strict Zod schemas.
- **Origin, size, and rate limits:** Foreign `Origin` headers receive `403` (no wildcard CORS). JSON bodies are capped (`64 KB` on `/api/review` and `/api/scope-check`, `128 KB` on `/api/followup`). In-memory sliding windows enforce **12 req/min**, **60 req/hr**, **2 concurrent per IP**, and `DAILY_REVIEW_CAP` (default `1,500`/UTC day) per server instance.
- **Privacy-safe logging & safe rendering:** Logs record only `requestId`, `route`, `status`, `durationMs`, `inputLength`, truncated SHA-256 `ipHash`, and `errorClass`. User and model text render exclusively via React text nodes (enforced by `scripts/security-check.mjs`).
- **Dependency audit:** `bun audit` checked `357` packages in this workspace with `0` known vulnerabilities reported.
- **Known limitations:** In-memory rate limits reset on restart and are not shared across serverless instances. LLM outputs are probabilistic and should always be reviewed before sending to a client. These controls reduce risk but do not constitute a formal security certification or absolute guarantee.

---

## Testing & Feedback Evidence

Automated unit and end-to-end test frameworks (such as Vitest or Playwright) are **not** currently configured in this repository. Verification currently consists of:

| Command | What it verifies | Latest result |
| --- | --- | --- |
| `npm run lint` | TypeScript compilation check (`tsc --noEmit`) | Passed (0 errors) |
| `npm run lint:security` | ESLint checks on `public/theme-init.js`, `scripts/security-check.mjs`, and `eslint.config.mjs`, plus static scanning across `src/`, `server/`, `api/`, `server.ts`, and `public/` for forbidden DOM sinks, `eval`, and key literals | Passed |
| `npm run build` | Production Vite build verification into `dist/` | Passed (`2.28s`) |
| `bun audit` | Dependency vulnerability scan against `bun.lock` (`357` packages) | Passed (`0` vulnerabilities) |
| Targeted Node checks (`npx tsx`) | `GEMINI_MODEL` normalization/validation, `modelUsed: null` fallback when `GEMINI_API_KEY` is unset, `IDB_UNAVAILABLE` error path, and verbatim quote matching across all 3 built-in samples (`very-vague`: `1/2/10/0`, `partly-clear`: `4/5/6/0`, `contradictory`: `2/7/7/1` confirmed/unclear/missing/conflicts) | Passed |
| Live Chromium + Gemini walkthrough | `GET /api/health` (`gemini-3.5-flash-lite` -> `200 OK`), live Gemini reviews on `Partly clear` and `Contradictory` (`partial: false`), Brief/Ask/Scope Lock (`Scope v1`), and `/projects` IndexedDB persistence with 2 separate projects (`1280x860`) | Passed (0 console errors, 0 page errors) |

End-to-end workflows (samples, file parsing, review workspace, follow-up comparison, conflict cards, scope lock, and `/organizers`) are also checked manually in the browser.

Automated unit, API smoke, and production CSP/budget checks are now wired via `npm test`, `npm run verify:prod`, and `.github/workflows/ci.yml` (with a ready-to-run Playwright suite in `tests/e2e/app.spec.ts` executed in CI with Chromium).

### Structured User Feedback Log

Real beta submissions can be sent via the `/contact` quick feedback form (`POST /api/feedback`) and tracked in [docs/FEEDBACK_LOG.md](docs/FEEDBACK_LOG.md). No external user-testing responses have been fabricated:

| Date | Tester role | Scenario tested | What worked | Issue / confusion | Change made |
| --- | --- | --- | --- | --- | --- |
| *(Pending)* | *(e.g. freelance designer / peer)* | *(e.g. Contradictory sample or real brief)* | *(To be filled after session)* | *(To be filled after session)* | *(Commit / fix if any)* |

---

## Round 1 vs Round 2

| Area | Round 1 Plan | Round 2 Implemented |
| --- | --- | --- |
| **Stack & Hosting** | Planned Next.js + TypeScript | React 19 + Vite + Express serverless API (`api/index.ts`) on Vercel |
| **Input & Files** | Pasted text only | Pasted text plus browser-local PDF (<= 30 pages), DOCX, TXT, and MD extraction (<= 5 MB) |
| **Models & Fallback** | Single model named (`gemini-3.5-flash-lite`) | `gemini-3.5-flash-lite` default -> `gemini-3.1-flash-lite` -> `gemini-helium` (with optional `GEMINI_MODEL` override, model-compatibility `thinking_level` guard, and rules-only fallback) |
| **Evidence Gate** | Drop unquoted items | Downgrade unverified, > 15-word, or vague quotes to **Unclear** with a clear reason |
| **Workflow Beyond Single Review** | One-shot request review | Follow-up reply comparisons (with approval), three-layer conflict warnings, versioned scope lock & change checks, and multi-project IndexedDB history with JSON export/import |
| **Performance** | Initial single bundle (`644.2 KB`) | Split & deferred loading: initial split milestone `320.06 KB` (`99.84 KB` entry); current build after multi-project management is **`334.16 kB` preloaded JS** (`104.15 kB` gzip, `103.40 kB` entry) + `73.89 kB` CSS (`14.37 kB` gzip). Smaller bundles do not guarantee a proportional real-world speed-up; Lighthouse scores were not measured in this container. |
| **Testing** | Planned Vitest & Playwright | No Vitest/Playwright suite yet; verified with `tsc --noEmit`, `lint:security`, `vite build`, and targeted Node checks |

## Roadmap

### Three core workflow improvements delivered (beyond the initial single-request brief)

1. **Client Reply Updates (`POST /api/followup`, `ReplyComposer`, `SuggestedChangesCard`):** Compare up to 6 client follow-up replies against existing items and approve or skip each suggested change before modifying the brief.
2. **Conflict Warnings (`src/lib/conflicts.ts`, `ConflictCard`):** Three-layer detection (scope, value, and exclusion rules plus model-reported pairs) that quotes both conflicting statements side by side without picking a side.
3. **Scope Lock & Change Check (`POST /api/scope-check`, `ScopePanel`):** Lock Confirmed requirements into versioned snapshots (up to 5) and classify new client asks as `inside`, `new`, `changes`, or `unclear`.

*Additional implemented capability:* **Multi-Project Management & Review History** (`/projects`, `src/lib/projectStore.ts`, `ProjectContextBar`) lets freelancers keep independent client projects, versioned review histories, read-only past snapshots, and Zod-validated JSON export/import backups locally in browser IndexedDB.

### Planned Round 3 priorities

The following improvements are **planned for Round 3** and are **not yet implemented**:

1. **Smarter evidence verification:** Explicitly distinguish exact verbatim quotes, paraphrased statements, and inferred details instead of treating non-verbatim wording uniformly.
2. **OCR for scanned PDFs and photos:** Add optical character recognition for image-based PDFs and photos with confidence warnings so low-confidence text is flagged before quoting.
3. **Hindi and Hinglish support:** Improve detection, vague-term rules, and prompt handling for Hindi and mixed Hindi-English (Hinglish) client messages.

### Longer-term possibilities (not implemented)

- Cloud accounts with sync across devices and cross-device history
- Speech-to-text for voice notes and additional regional languages (such as Gujarati)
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
   npm run lint
   npm run lint:security
   npm run build
   ```
5. Open a pull request describing what changed and how you verified it.

---

## License and Credits

- **License:** [MIT License](LICENSE) (`Copyright (c) 2026 Ruturaj Raju Kulkarni (iflixeditor)`).
- **Built with:** [React](https://react.dev/), [Vite](https://vite.dev/), [Tailwind CSS](https://tailwindcss.com/), [Express](https://expressjs.com/), [Zod](https://zod.dev/), [PDF.js](https://mozilla.github.io/pdf.js/), [Mammoth](https://github.com/mwilliamson/mammoth.js), [Lucide](https://lucide.dev/), [GSAP](https://gsap.com/), [Paper Shaders](https://paper.design/), and the [Google Gemini API](https://ai.google.dev/) via `@google/genai`.
- **Fonts:** Hanken Grotesk, Instrument Sans, and Geist Mono loaded from Google Fonts.
- **Hosting:** Vercel.
- **Note:** This project is independent and is not affiliated with or endorsed by Google, Vercel, or any listed library maintainer.
