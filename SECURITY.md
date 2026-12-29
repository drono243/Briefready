# Security Overview — BriefReady

This document records the safeguards implemented in BriefReady, the controls verified in this workspace, and the limitations and cloud-side actions that remain the operator's responsibility.

## Threat Model

BriefReady handles untrusted client-supplied text, locally parsed documents (text-selectable PDF, DOCX, TXT, MD), scanned PDFs/images sent to `/api/ocr` (max `3 MB`), and consented meeting audio sent to `/api/transcribe` (max `3 MB` / `10 min`, recorded at `32 kbps`), and calls a server-side Gemini model using `GEMINI_API_KEY`. The main risks addressed are:

- **API key exposure** through client bundles, source maps, logs, or error messages.
- **Quota drain and server exhaustion** via oversized bodies, rapid automated submissions, concurrent requests, or unused endpoints.
- **Browser script injection (XSS)** via pasted text, extracted document text, edited brief/checklist fields, model output, external links, or downloaded filenames.
- **Prompt injection** attempting to override review instructions or extract system prompts.
- **Server crashes or data leakage** through malformed payloads, corrupted browser drafts, or verbose error responses.

## Controls Implemented

### Secrets and Build Output
- `GEMINI_API_KEY` is read exclusively on the server (`server/gemini.ts`) from `process.env.GEMINI_API_KEY` and is never exposed to client code or prefixed with `VITE_`.
- `.env*` files are excluded in `.gitignore` while `.env.example` contains placeholders only (`GEMINI_API_KEY`, `GEMINI_MODEL`, `ALLOWED_ORIGINS`, `DAILY_REVIEW_CAP`, `APP_URL`, `DIAG_TOKEN`, `VITE_SUPPORT_EMAIL`).
- Production source maps are disabled in `vite.config.ts` (`build: { sourcemap: false }`).

### Server Input, Origin, and Timeouts (`server/app.ts`, `server.ts`)
- `x-powered-by` is disabled (`app.disable('x-powered-by')`).
- `trust proxy` is set to `1` so `req.ip` resolves from a single trusted proxy hop rather than a spoofable client header.
- `POST /api/review`, `POST /api/followup`, and `POST /api/scope-check` accept only `application/json` (`415` otherwise), cap JSON bodies (`64kb` on `/api/review` and `/api/scope-check`, `128kb` on `/api/followup`; `413` if exceeded), reject malformed JSON (`400`, no stack trace), and validate payloads against strict Zod schemas (`400`).
- `POST /api/ocr` caps JSON bodies at `4.2mb` (base64 framing for a `3 MB` PDF, JPG, or PNG file stays under Vercel's `4.5 MB` serverless body limit), checks file magic bytes (`%PDF-`, JPEG, PNG), detects password-protected PDFs (`422`), and validates `pages[] > lines[]` output strictly with Zod.
- `POST /api/transcribe` caps JSON bodies at `4.2mb` (base64 framing for a `3 MB` MP3, WAV, M4A, WEBM, or MP4 file stays under Vercel's `4.5 MB` serverless body limit), enforces `consentConfirmed: true` (`400 CONSENT_REQUIRED`), checks audio magic bytes, rejects silent WAV buffers (`400 SILENT_OR_UNREADABLE`), and caps duration at `10 minutes`. Live and online recordings encode at `32 kbps` and auto-stop before `3 MB` while keeping what was recorded.
- Input text is stripped of NUL and ASCII control characters (preserving `\n` and `\t`), normalized to NFC, trimmed, and bounded (`20` to `12,000` characters on `/api/review`, up to `6,000` characters for new replies/scope checks).
- Requests with an `Origin` header must match the same origin (from `Host` or validated `X-Forwarded-Host` behind the single trusted proxy), `APP_URL`, Vercel host environment variables, or an origin listed in `ALLOWED_ORIGINS`; otherwise the server responds `403`. No wildcard CORS headers are sent. `OPTIONS` preflight requests return `204` without permissive CORS headers.
- Server timeouts in `server.ts`: `requestTimeout = 70s`, `headersTimeout = 66s`, `keepAliveTimeout = 65s` (above typical reverse-proxy idle windows and the `25s` per-call model timeout).
- Legacy unused upload/Q&A endpoints (`/api/analyze-file`, `/api/ask-file`) have been removed; unknown `/api/*` routes return JSON `404`. (`GET /api/diag` returns `404` unless `DIAG_TOKEN` is configured.)
- All unexpected errors return a generic JSON error with a `requestId` and never a stack trace or internal error message.

### Abuse and Cost Controls (`server/rateLimit.ts`)
- Per-IP sliding windows on `POST /api/review`, `POST /api/followup`, and `POST /api/scope-check`: **12 requests per minute** and **60 requests per hour** (scaled per 6,000 characters on multi-message endpoints).
- Per-IP concurrency cap: **max 2 concurrent in-flight** model calls.
- Global daily cap: `DAILY_REVIEW_CAP` (default `1500`, resetting at UTC midnight), returning `429` with `Retry-After`.
- Client UI displays `"Too many reviews right now. Please try again in {n} seconds."` for per-IP `429` responses and `"The review service has reached its daily limit. Please try again later."` for the daily cap.
- `GET /api/health` is rate-limited (`10/min` per IP) and in production (`NODE_ENV=production`) returns only `{ "ok": true }` (or `503 { "ok": false }`) with no model name or error detail.
- No sample cache is currently enabled; if a sample cache is added later, cache hits should bypass rate-limit counters.

### Prompt Injection and Output Validation (`server/gemini.ts`, `src/lib/schemas.ts`, `server/rules.ts`)
- Each model call wraps untrusted client text in a random per-call delimiter (`UNTRUSTED_<24-hex>`) generated server-side and instructs the model to treat everything between the delimiters strictly as data. Input containing the delimiter is rejected (`400`).
- Gemini calls run with **no tools**, **no URL access**, and `store: false`. `thinking_level: 'minimal'` is sent only for the verified built-in candidate models (omitted for unknown `GEMINI_MODEL` overrides to avoid HTTP 400 errors on models that reject it), and deterministic fallbacks return `modelUsed: null`.
- Invalid `GEMINI_MODEL` values are ignored safely with a single deduplicated warning (`ignored_invalid_model_env`).
- Raw model JSON output is validated strictly with Zod: enum checks for `status`, `category`, and `topic`; max `40` items and `12` questions; `label <= 120`, `reason <= 240`, `question <= 200`; control characters stripped; unknown fields dropped; invalid items dropped individually.
- Model-supplied offsets are ignored; the server always recomputes `[start, end)` spans via `locateQuoteInText`.

### Browser Rendering, Links, Downloads, and File Extraction
- All user, file, and model text is rendered strictly through React text nodes; highlights split the text into segments. No `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval`, or `new Function` exist in the codebase.
- `eslint.config.mjs` (for JS/MJS files) plus `scripts/security-check.mjs` (for `.ts`/`.tsx`/`.js`/`.mjs`, since `@typescript-eslint/parser` does not yet support TypeScript 7) run via `npm run lint:security` and forbid `eval`, implied eval, `new Function`, `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, and key-like literals.
- WhatsApp (`https://wa.me/?text=...`) and email (`mailto:?subject=...&body=...`) URLs use `encodeURIComponent`, validate fixed schemes, and render with `rel="noopener noreferrer"`.
- Downloaded briefs use a `Blob` with `type: text/markdown;charset=utf-8` and a filename stripped of path/control characters, capped at `80` characters.
- Client-side file extraction (`src/lib/fileExtract.ts`) enforces a 5 MB file cap, validates magic bytes (`%PDF-`, ZIP central directory with `word/document.xml` and <= 50 MB uncompressed size, UTF-8 without NUL), runs `pdfjs-dist` (`6.5.438`) in a dedicated module worker with `isEvalSupported: false`, `enableXfa: false`, `disableFontFace: true`, max 30 pages, and a 15-second watchdog. Files never leave the browser.

### Browser Storage (`src/lib/projectStore.ts`, `src/lib/reviewDraftStore.ts`, `src/lib/projectSchemas.ts`, `src/lib/workspaceDraft.ts`)
- Multi-project metadata and versioned review histories persist locally in browser **IndexedDB** (`briefready_projects_db`, version `1`, with `projects`, `reviews`, and `meta` stores). Per-review autosaved drafts persist separately in **IndexedDB** (`briefready_review_drafts_db`, keyed by `reviewId`), storing typed text, uploaded OCR previews, recorded/uploaded audio blobs, edits, confirmations, results, and the active step so switching reviews or refreshing never mixes or loses data. Data stays local to the browser and is not automatically synced to a cloud account. Storage quota exhaustion (`QuotaExceededError`) is mapped to an actionable `IDB_QUOTA_EXCEEDED` message prompting users to export and remove old projects.
- Exported project backups (`schemaVersion: 1`, `app: 'BriefReady'`) are strictly validated on import with Zod (`ProjectExportBundleSchema`), enforce field and array limits, strip unknown fields, and remap all project and review IDs so existing projects cannot be overwritten.
- Unsubmitted intake drafts in `localStorage` (`briefready_draft_v1`) include schema versioning (`version: 1`) and `savedAt`, are wrapped in `try/catch`, capped at `400 KB` (`MAX_DRAFT_BYTES`), expire after `7 days`, and are validated with Zod on load. Legacy `briefready_workspace_draft_v1` drafts migrate once into IndexedDB non-destructively (kept as a local backup).
- **New request** creates a fresh isolated `reviewId` draft without deleting saved projects or previous reviews' OCR/audio data. Deleting a project, recording, or uploaded file requires explicit confirmation. Secrets are never persisted.

### Optional Local Browser Accounts (`src/lib/auth.ts`)
- BriefReady provides optional local-only Sign up and Log in routes (`/signup`, `/login`) with zero server calls, zero cookies, and zero feature gating. Every tool feature remains usable without signing in.
- Accounts are stored locally in browser **IndexedDB** (`briefready_auth_db`, version `1`, `accounts` object store with unique `email` index). Passwords are never stored in plaintext; each account stores a random 16-byte salt and a 32-byte derived hash using **WebCrypto PBKDF2-SHA256** (`600,000` iterations).
- Measured PBKDF2-SHA256 timing in Node `v22.24.0` (`webcrypto`): `143–174 ms` per derivation (latest run: `173.5 ms`; estimated `~571–694 ms` at 4x CPU throttle). Live browser 4x CPU throttling was not run in this container.
- Hash and demo password comparisons use constant-time byte comparison (`timingSafeEqualBytes`). Failed logins for unknown emails still run a dummy PBKDF2 derivation to keep timing uniform.
- Input rules enforce normalized email validation (NFC, trimmed, lowercase, max `254` chars) via Zod, untrimmed passwords (`8` to `128` chars), and a `100`-entry common-password blocklist.
- A built-in demo account pair (`demo@briefready.example` / `1234`) is rejected on sign-up, never stored in IndexedDB, sets `isDemo: true` on the session, and grants no extra privileges.
- Sessions (`briefready_auth_session_v1`) and failed-login lockout state (`briefready_auth_lockout_v1`) live in `localStorage`, are validated with Zod on read, and silently discarded if malformed or expired (`30`-day session TTL). Failed logins lock out after `5` attempts (`30s`, `60s`, `120s` progression). Tabs sync via `BroadcastChannel` and `storage` events.
- **Limitation:** Local PBKDF2 accounts protect nothing against someone with access to the browser profile, have no password reset, no email verification, and no cloud sync.

### Security Headers (Production Only)
When `NODE_ENV=production`, the server sends:
- `Content-Security-Policy`:
  `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'sha256-03H/EKQ3LJuQsQVJzaVxXiTovqZXv4fPdrGh2+TOZOc='; style-src-attr 'unsafe-inline'; font-src 'self'; img-src 'self' data:; media-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests`
- `Strict-Transport-Security: max-age=31536000`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer`
- `Permissions-Policy: camera=(), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()`
- `Cross-Origin-Opener-Policy: same-origin`
- `Cache-Control: no-store` on every `/api/*` response (both dev and production).

The pre-paint theme script was moved out of `index.html` into `/public/theme-init.js` so `script-src` needs no `'unsafe-inline'`. Headers are gated on `NODE_ENV=production` so the AI Studio preview iframe continues to render cleanly.

**CSP style exception**: React inline `style={{...}}` attributes (used for dynamic progress bar scale, popover positioning, scroll transforms, and animation delays) require `style-src-attr 'unsafe-inline'`. `<style>` elements (`style-src`) stay restricted to `'self'` plus the single SHA-256 hash (`'sha256-03H/EKQ3LJuQsQVJzaVxXiTovqZXv4fPdrGh2+TOZOc='`) for the runtime `<style data-paper-shader>` element injected by `@paper-design/shaders`. No `'unsafe-inline'` is allowed in `style-src` or `script-src`, and fonts are self-hosted (`font-src 'self'`).

### Monitoring, Analytics, and Feedback (`server/monitoring.ts`, `src/lib/monitoring.ts`, `src/lib/analytics.ts`)
- **Error monitoring (optional):** Server (`SENTRY_DSN`) and browser (`VITE_SENTRY_DSN`) send minimal, scrubbed event envelopes (`errorClass`/`errorName`, route path, status, `requestId`) with zero brief text, emails, API keys, or raw IP addresses. Both are complete no-ops when unset.
- **Privacy-safe analytics (optional):** `trackEvent` only transmits allowlisted event names and short primitive properties when `VITE_ANALYTICS_ENDPOINT` or `VITE_PLAUSIBLE_DOMAIN` is configured; zero third-party trackers run by default.
- **Dynamic CSP:** `connect-src` stays strictly `'self'` unless a valid HTTPS telemetry origin is configured via env vars.
- **Feedback endpoint (`POST /api/feedback`):** Requires `application/json`, validates strictly with `FeedbackRequestBodySchema` (10 to 1,000 chars), rate-limits to `5` submissions/hour per IP, logs sanitized metadata only, and only forwards to `FEEDBACK_WEBHOOK_URL` when it is a valid `https:` URL (preventing HTTP SSRF).

### Privacy-Safe Logging
- `/api/*` logs are single-line JSON containing only `requestId`, `route`, `status`, `durationMs`, `inputLength`, a truncated SHA-256 `ipHash`, and `errorClass`.
- Request text, file contents, API keys, and raw IP addresses are never logged.

### Dependencies
- `zod` (`4.6.7`) provides shared strict runtime validation; `eslint` and `scripts/security-check.mjs` run security checks (`npm run lint:security`); `lucide-react` provides UI icons.
- Committed lockfile: `bun.lock`. Running `bun audit` checked `357` packages and found `0` known vulnerabilities.

## What Is Not Covered (Operator Action Required)

1. **Per-instance in-memory rate limits**: Limits in `server/rateLimit.ts` reset on server restart / serverless cold start and are not shared across multiple instances.
2. **Cloud-side controls to configure**:
   - **Instance/concurrency limits** in the hosting platform (Vercel / Cloud Run) to cap aggregate spend.
   - **Google Cloud Billing budget alerts** and API quota caps on the Gemini API project.
   - **API key restrictions** (restrict `GEMINI_API_KEY` to the Gemini API and appropriate service/IP rules).
   - **WAF / Edge rate limiting** at the CDN or edge layer for distributed abuse protection.
   - **Secret rotation** schedule for `GEMINI_API_KEY` (and `DIAG_TOKEN` if temporarily enabled).
3. **No server-side user authentication**: BriefReady has no server database or server-side sessions. Optional accounts at `/signup` and `/login` are strictly local to the browser profile (see Optional Local Browser Accounts above).
4. **Git history scan**: This local container does not include `.git` history, so historical commits cannot be scanned for leaked keys here.
5. **Production browser CSP test**: Production CSP headers are configured in `server/app.ts` (`NODE_ENV=production`); run a live browser DevTools check on the deployed HTTPS domain to confirm zero runtime CSP violations during PDF/DOCX extraction and theme switching.
6. **AI model limitations**: Prompt-injection defenses reduce risk significantly, but LLM behavior is probabilistic and output is treated as untrusted data validated on the server.
