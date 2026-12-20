# BriefReady

BriefReady helps freelancers review a client request before replying. Paste an email or chat message (or attach a PDF, Word, Excel, or PowerPoint file), and BriefReady places the original text beside an annotated review that sorts every point into **Confirmed**, **Unclear**, or **Missing**. From that review, it builds an editable project brief, a deliverables checklist, and a prioritised list of questions ready to send as a chat message or email.

The core rule is strict: **nothing is presented as fact unless the client's own words support it.** Unresolved fields read `"To be confirmed"`.

No login, no accounts, no database. One page, one route.

## What it does

- **Intake and samples**: Paste a client request (20 to 4,000 characters), submit with `Ctrl/Cmd + Enter`, or load one of three built-in samples (*Very vague*, *Partly clear*, *Contradictory*). Unsent drafts persist only in browser `localStorage`.
- **Optional file analysis**: Upload a `.pdf`, `.docx`, `.xlsx`, or `.pptx` brief (up to 10 MB) to summarise key points, extract structured fields, ask grounded questions about the file, and send the extracted wording into the proofreading workspace.
- **Annotated paper**: The original text stays read-only on the left with inline SVG proofreader marks:
  - **Confirmed**: solid 1.5px ink underline on taupe highlight (`#f5f3f1`) with a tick mark.
  - **Unclear**: wavy 1.5px ink underline on stone highlight (`#ebe8e4`) with a question mark.
  - **Missing**: dashed-outline rows with a caret insertion mark (no text anchor).
  Selecting any phrase on the paper opens a popover to add a user-authored **Confirmed** or **Unclear** note.
- **Notes rail**: Summary counts with an interactive solid/dashed/dotted hairline meter to filter rows and dim non-matching marks on the paper. Every row supports changing status, editing the label, removing the row, and jumping to the exact quote in the request. User-created or edited rows display `"Edited by you"`.
- **Brief tab**: Generates an editable project brief (**Summary**, **Deliverables**, **Features**, **Constraints**, **Dates**, **Responsibilities**, and **To be confirmed**) plus a checkable, editable, addable **Deliverables checklist**. Actions include **Copy brief (Markdown)**, **Copy plain text**, **Download .md**, and **Copy checklist** with inline `"Copied"` / `"Saved"` feedback.
- **Ask tab**: Groups client questions by priority (**P1** scope/cost/deadline, **P2** content and responsibilities, **P3** preferences), selecting P1 and P2 by default up to 7 questions, with inline editing, **Show more**, offers to remove questions once their topic is marked Confirmed in Notes, and live **Chat** and **Email** message previews with one-click copy.
- **How it decides sheet**: Explains the five review rules alongside the active model names and privacy disclosure.

## Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4 (`src/`). Single-page layout with no routing library and no client-side Gemini SDK imports.
  - `src/types/review.ts`: Shared data shapes (`ReviewItem`, `ReviewQuestion`, `ReviewResult`, `FileAnalysisResult`), 12 decision topics, and sample requests.
  - `src/lib/workspaceState.ts`: Counts, overlap-safe text segmentation for nested marks, user annotation helpers, `aria-live` announcement builder, and local draft storage.
  - `src/lib/briefBuilder.ts`: Pure deterministic brief generator, manual override merging, checklist reconciliation, and Markdown/plain-text exporters.
  - `src/lib/askBuilder.ts`: Priority sorting, default selection cap (max 7), resolved-topic detection, and Chat/Email message formatters.
  - `src/components/`: `Header`, `Footer`, `HowItDecidesSheet`, `IntakeView`, `FileAnalysisPanel`, `AnnotatedPaper`, `NotesRail`, `BriefPanel`, `AskPanel`, and `ProofMarks`.
- **Backend**: Express + TypeScript (`server.ts`, `server/`). Serves the Vite dev middleware in development, static `dist/` assets in production, and four API routes:
  - `GET /api/config`: Returns active model names for the disclosure sheet (no secrets).
  - `POST /api/review`: Runs the full proofreading pipeline.
  - `POST /api/analyze-file`: Reads an uploaded document with `gemini-helium` via `inlineData`.
  - `POST /api/ask-file`: Answers follow-up questions strictly grounded in the uploaded document.
  - `server/rules.ts`: Case-insensitive, whitespace-normalised verbatim quote locator, deterministic vague-term/currency/date scanner, deduplication, and rule-only fallback builder.
  - `server/rateLimit.ts`: In-memory sliding-window rate limiter (12 requests per minute per IP).
  - `server/gemini.ts`: Server-side `@google/genai` Interactions API wrapper (`store: false`, 30s timeout, single retry on invalid JSON, `GEMINI_MODEL` validation).

## The review pipeline (`POST /api/review`)

1. **Validate**: Trims whitespace and requires 20 to 4,000 characters; otherwise returns HTTP `400` with a plain message (`EMPTY`, `TOO_SHORT`, `TOO_LONG`).
2. **One model call**: Calls `ai.interactions.create` with a strict JSON response schema and `store: false`. System instructions forbid inferring or filling gaps, require verbatim contiguous quotes of 15 words or fewer, and treat the client message strictly as untrusted data (ignoring embedded commands).
3. **Twelve decision topics checked on every request**: `goal`, `audience`, `pages`, `features`, `content`, `assets`, `timeline`, `budget`, `hosting`, `maintenance`, `approval`, and `definition of done`.
4. **Server-side offset verification**: The server locates each quote in the original text (case-insensitive, whitespace-normalised) and computes exact `start` and `end` character offsets. Any **Confirmed** item whose quote cannot be located verbatim (or exceeds 15 words) is demoted to **Unclear** with the reason `"Exact wording could not be located"`.
5. **Deterministic rules**: Runs on every request to flag subjective/vague adjectives (`modern`, `simple`, `clean`, `fast`, `quickly`, `ASAP`, `minimal`, `premium`, etc.), budgets without a currency (for example `"40k"`), and dates/holidays without a year (for example `"before Diwali"`). Overlapping spans between rules and model items are deduplicated.
6. **Hardening**: 12 requests per minute per IP (`429` with `Retry-After`), 30-second timeout, and one retry if the model returns invalid JSON.
7. **Partial fallback**: If the model fails after retry (or the key is unavailable), BriefReady returns a rule-only review with `partial: true`, and the workspace displays a plain **Partial review** notice explaining that only built-in text rules ran.

## Why the brief is built only from Confirmed items

The **Brief** tab makes zero model calls. It is a pure client-side function of items whose status is `confirmed`. Any section with no Confirmed items shows `"To be confirmed"`, and all `unclear` and `missing` items appear together in the final **To be confirmed** list.

This keeps guesswork out of scope documents: a freelancer cannot accidentally promise a budget, deadline, or deliverable that the client never confirmed verbatim. Changing an item's status in **Notes** immediately updates every unedited brief section and reconciles untouched checklist rows. Once a user edits a section manually, auto-updates pause for that section until they click **Reset to confirmed items**.

## Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Yes (for model reviews and file analysis) | None | Server-side API key used by `@google/genai`. Never sent to the browser. |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Optional model override for `POST /api/review`. Validated against a safe `gemini-*` pattern; invalid values fall back to the default. |
| `PORT` | No | `3000` | Port for the Express server. |

Copy `.env.example` to `.env` for local runs and configure secrets via your environment.

## How to run

```bash
npm install
npm run dev
```

Additional commands:

```bash
npm run lint     # TypeScript check (tsc --noEmit)
npm run build    # Production Vite build into dist/
```

## Libraries and fonts used

- **Runtime**: `react` (`^19.0.1`), `react-dom` (`^19.0.1`), `express` (`^4.21.2`), `@google/genai` (`^2.4.0`), `dotenv` (`^17.2.3`), `lucide-react` (`^0.546.0`, limited icon set for affordances only).
- **Tooling**: `vite` (`^8.3.0`), `@vitejs/plugin-react`, `tailwindcss` (`^4.3.3`), `@tailwindcss/vite`, `typescript`, `tsx`, `esbuild`.
- **Fonts** (loaded from Google Fonts with system fallbacks):
  - **Hanken Grotesk** (weight 300, `-0.02em` tracking) for display headlines.
  - **Instrument Sans** (weights 400 and 500) for body copy and UI controls.
  - **Geist Mono** (weight 400, `13px`) for counters, quote labels, and character offsets.
- **Marks**: Custom 1.5px-stroke inline SVG proofreader marks (`ConfirmedMark`, `UnclearMark`, `MissingMark`).

## AI-assistance disclosure

- BriefReady uses Gemini models strictly on the server (`POST /api/review` defaults to `gemini-3.5-flash-lite`; `POST /api/analyze-file` and `POST /api/ask-file` use `gemini-helium`).
- Requests are sent with `store: false`, and BriefReady itself does not persist client requests on a server or database. Drafts remain in your browser.
- Model outputs are never trusted blindly for facts or positions: the server verifies every quote verbatim, runs deterministic rules alongside the model, demotes unverifiable Confirmed quotes to Unclear, and falls back to rules alone when the model is unavailable.
- This application was built with AI coding assistance and audited against live API calls, validation edge cases, prompt-injection inputs, rate limiting, and fallback rules.
