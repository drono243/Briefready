# Real-World User Feedback Log

No external tester submissions have been fabricated or pre-filled here. Record verified sessions as real freelancers, agencies, and clients test BriefReady using the `/contact` feedback form or live interviews.

## Testing Protocol

Ask each tester to run 1 real or anonymized client message (or one built-in sample) through BriefReady and report:

1. Whether the Confirmed / Unclear / Missing classification matched their own judgment.
2. Whether any conflict warnings or follow-up questions were helpful, duplicated, or missed.
3. Any friction across intake, file upload (PDF/DOCX), brief export, scope lock, or `/projects`.

## Verified Sessions

| Date | Tester role | Scenario tested | Rating (1-5) | What worked | Issue / confusion | Change made |
| --- | --- | --- | --- | --- | --- | --- |
| *(Pending real sessions)* | | | | | | |

## Collection Pipeline

- In-app submissions sent via `/contact` hit `POST /api/feedback` (strict Zod schema, per-IP rate limit, sanitized text).
- When `FEEDBACK_WEBHOOK_URL` is configured on the server, submissions are forwarded to that HTTPS webhook.
- When `FEEDBACK_WEBHOOK_URL` is unset, submissions are recorded only as sanitized structured JSON server logs (no client brief secrets should be submitted).
