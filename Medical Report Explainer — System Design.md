# Medical Report Explainer — System Design

Nov 11, 2026 · @chandani

## Overview

Users upload a lab report, check the values we extracted, and get a plain-language explanation of what is low, high or critical, plus everyday steps they can take. The app educates; it never diagnoses or recommends medicines.

**Goals for the MVP**

- Read a PDF or phone photo of a lab report into structured values with at least 95% field accuracy on our test set.
- Let the user correct any value before anything is explained.
- Explain six common panels: CBC, lipid profile, kidney function (KFT), liver function (LFT), thyroid and HbA1c.
- Send anyone with a critical value to a doctor, every time, without depending on the AI.

**Non-goals for the MVP**

- Diagnosis, medicine or dose advice, or treatment plans.
- Imaging reports (X-ray, MRI), prescriptions, or discharge summaries.
- Native mobile apps. The web app is mobile-friendly and can open the phone camera.

**Decisions taken**

| Area | Decision | Why |
| --- | --- | --- |
| Platform | Web first (Next.js) | Fastest to build and test; the same API serves a mobile app later |
| API | Node.js + TypeScript (Fastify) | Same language as the frontend; strong for auth, uploads and CRUD; less boilerplate than NestJS for a small team |
| AI and document work | Python worker | Best libraries for PDF, image and AI work; scales separately from the API |
| Node to Python | Jobs table in Postgres, no direct calls | Survives crashes and restarts; no extra infrastructure |
| Database | Postgres 16 + pgvector | One database for data, jobs and the knowledge base |
| Files | S3-compatible storage, Mumbai region (MinIO locally) | Keeps health data in India |
| AI provider | Swappable interface; Claude by default; mock mode for development | Avoids lock-in; the team can work without an API key |
| Login | Email + password (JWT) | Simplest to start; phone OTP in phase 2 |
| High / low / critical | Plain code with clinician-approved thresholds | The AI never decides severity |

## Architecture

The browser talks only to the Node API. Node and Python never call each other; they share Postgres, where Node writes jobs and Python picks them up.

&#91;embedded content: system architecture · Node in front, Python behind\]

The Rules module sits between the two AI steps and never calls the AI, so severity is always decided by code.

| Component | Owns | Never does |
| --- | --- | --- |
| Web app (Next.js) | Login, upload, review form, explanation screens, polling for status | Parsing, medical logic, talking to Python or the AI |
| Node API (Fastify) | Auth, file upload to storage, reports and results CRUD, creating jobs, account deletion, the database schema and migrations | Slow work (over \~2 s), AI calls, medical rules |
| Postgres | Users, reports, test results, explanations, jobs queue, knowledge base, AI call log | — |
| File storage (S3 / MinIO/localstack) | Original report files, encrypted at rest | — |
| Python worker | Claiming jobs, extraction, normalization, rules engine, knowledge lookup, explanation, safety checks | Serving HTTP, changing the schema |
| AI model API | Reading the report into JSON; writing plain-language explanations | Deciding whether a value is low, high or critical |

**One rule decides most arguments:** Node owns users and requests; Python owns medical logic.

**Inside the worker** there are five modules, each a separate Python file with its own tests:

1. `extract`: sends the file to the AI with a fixed JSON schema and returns raw rows.
2. `normalize`: maps names like "Hb" and "Haemoglobin" to one test code, converts units, parses numbers and ranges.
3. `rules`: labels each value low, normal, high, or critical. Plain code, no AI.
4. `knowledge`: fetches reviewed explanation passages for each test and direction.
5. `explain`: asks the AI to write the explanation from those passages only, then runs safety checks on the output.

## End-to-end flows

A report moves through two jobs: `parse` after upload and `explain` after the user confirms. The user's review sits between them, so nothing is explained from values the user has not checked.

**Flow 1: upload and parse**

1. **Web:** the user picks a PDF, JPG or PNG (max 10 MB) or takes a photo. It calls `POST /reports` with the file.
2. **Node:** checks the login, file type and size. Saves the file to storage as `reports/<userId>/<reportId>.<ext>`.
3. **Node:** in one database transaction, inserts the report (`status = parsing`) and a job (`type = parse`, `status = pending`). Returns `{ id, status }` right away.
4. **Web:** shows "Reading your report…" and calls `GET /reports/:id` every 3 seconds.
5. **Python:** claims the job, downloads the file, runs `extract`, then `normalize`.
6. **Python:** saves each row to `test_results`, keeping the AI's original reading in `ai_snapshot`. Sets the report to `needs_review` and the job to `done`.
7. **Python, on failure:** retries up to 3 times (after 30 s, 2 min, 10 min). After the last failure the report becomes `failed` with a message the user can read, such as "We couldn't read this file. Try a clearer photo."

**Flow 2: review and confirm**

1. **Web:** shows the values in an editable form beside the report image. Rows with confidence below 0.8 are highlighted.
2. **Web:** the user edits, adds or deletes rows, then clicks Save (`PUT /reports/:id/tests`). Edited rows get `user_edited = true`.
3. **Web:** the user clicks Confirm (`POST /reports/:id/confirm`).
4. **Node:** sets the report to `explaining` and inserts an `explain` job, in one transaction.

**Flow 3: explain**

1. **Python:** claims the job and loads the confirmed values plus the user's age and sex.
2. **Python, `rules`:** labels each value. The reference range printed on the report wins; the catalog's range is the fallback.
3. **Python, `knowledge`:** fetches reviewed passages for each test code + direction (for example `hemoglobin` + `low`).
4. **Python, `explain`:** for every out-of-range value, asks the AI to write the explanation from those passages only. Normal values get a short fixed line, not an AI call.
5. **Python, critical values:** use a fixed, clinician-written message. The AI is not asked.
6. **Python:** checks every AI output for medicine names, doses and diagnosis language. If a check fails, it falls back to the reviewed passage text.
7. **Python:** saves the explanations, sets the report to `explained`.
8. **Web:** shows a summary card, one card per test, and a "Questions for your doctor" list.

**Report status values:** `parsing` → `needs_review` → `explaining` → `explained`, with `failed` possible from `parsing` or `explaining`. A `failed` report can be retried (`POST /reports/:id/retry`), which sends it back to the step that failed.

## Data model

Seven tables. Node owns the schema through SQL migration files in `db/migrations`; Python reads and writes only the columns listed as "Python writes".

| Table | Key columns | Written by |
| --- | --- | --- |
| `users` | `id`, `email` (unique), `password_hash`, `name`, `sex` (`male` / `female` / `other`), `date_of_birth`, `consent_at`, `created_at` | Node |
| `reports` | `id`, `user_id`, `status`, `file_key`, `file_mime`, `original_filename`, `lab_name`, `report_date`, `error_message`, failed\_step (parse / explain), `created_at`, `updated_at` | Node creates; Python writes `status`, `lab_name`, `report_date`, `error_message` |
| `test_results` | `id`, `report_id`, `position`, `raw_name`, `test_code`, `display_name`, `value_num`, `value_text`, `unit`, `ref_low`, `ref_high`, `ref_text`, `flag_on_report`, `confidence`, `page`, `ai_snapshot` (JSON), `user_edited`, `flag` | Python inserts; Node updates on user edit; Python writes `flag` |
| `explanations` | `id`, `report_id`, `test_result_id` (null for the summary), `kind` (`test` / `summary`), `flag`, `title`, `body`, `tips` (JSON list), doctor\_questions (JSON list), `see_doctor` (`none` / `routine` / `soon` / `urgent`), `sources` (JSON), `generated_by` (`ai` / `template`), `created_at` | Python |
| `jobs` | `id`, `report_id`, `type` (`parse` / `explain`), `status` (`pending` / `running` / `done` / `failed`), `attempts`, `max_attempts` (3), `run_after`, `locked_at`, `locked_by`, `last_error`, `created_at`, `updated_at` | Node inserts; Python updates |
| `kb_entries` | `id`, `test_code`, `direction` (`low` / `high` / `general`), `title`, `content`, `tips` (JSON), `source_name`, `source_url`, `reviewed_by`, `reviewed_at`, `version`, `embedding` (vector, phase 2) | Admin seed script; clinician review |
| `ai_calls` | `id`, `job_id`, `purpose`, `provider`, `model`, `prompt_version`, `input_tokens`, `output_tokens`, `latency_ms`, `ok`, `created_at` | Python |

**How the jobs table works as a queue**

- The worker claims one job at a time with `SELECT … WHERE status = 'pending' AND run_after <= now() ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1`, then sets `status = running`, `locked_at`, `locked_by`. `SKIP LOCKED` stops two workers taking the same job.
- Success: `status = done`. Failure: `attempts + 1`; if attempts are left, back to `pending` with a later `run_after`, otherwise `failed`.
- A job stuck in `running` for more than 10 minutes (the worker died) is put back to `pending` by the next worker that starts a poll.
- An index on `(status, run_after)` keeps the claim query fast.

**Deleting data:** deleting a report removes its file, results, explanations and jobs. Deleting an account does the same for every report, then the user row. Postgres foreign keys use `ON DELETE CASCADE`; Node deletes the files.

## Node API

All endpoints except signup, login and health need `Authorization: Bearer <token>`. A user can only see their own reports; asking for someone else's returns 404, not 403, so report ids can't be probed.

| Method + path | What it does | Returns |
| --- | --- | --- |
| `GET /health` | Liveness check | `{ ok: true }` |
| `POST /auth/signup` | Creates a user; needs `consent: true` | `{ token, user }` |
| `POST /auth/login` | Checks email + password | `{ token, user }` |
| `GET /me` | Current user profile | `user` |
| `DELETE /me` | Deletes the account, every report and every file | `204` |
| `POST /reports` | Multipart upload (`file`); saves the file, creates report + `parse` job | `201 { id, status }` |
| `GET /reports` | The user's reports, newest first | `[{ id, status, lab_name, report_date, created_at, flagged_count }]` |
| `GET /reports/:id` | Report, its tests and its explanations | `{ report, tests[], explanations[] }` |
| `GET /reports/:id/file` | Streams the original file for the review screen | file bytes |
| `PUT /reports/:id/tests` | Replaces the test rows with the user's corrected list; only while `needs_review` | `{ tests[] }` |
| `POST /reports/:id/confirm` | Locks values, creates the `explain` job | `{ id, status: "explaining" }` |
| `POST /reports/:id/retry` | Re-queues the failed step | `{ id, status }` |
| `DELETE /reports/:id` | Deletes the report and its file | `204` |

**Details that matter**

- **Passwords:** bcrypt, cost 12. Tokens: JWT signed with HS256, 7-day expiry. Phase 2 moves the token into an httpOnly cookie.
- **Uploads:** accept `application/pdf`, `image/jpeg`, `image/png`, `image/webp` up to 10 MB. Check the file's first bytes, not just its name.
- **Validation:** every request body is checked against a JSON schema; bad input returns `400 { error, details }`.
- **Rate limits:** 10 uploads per user per hour; 5 login attempts per minute per IP.
- **Errors:** never return stack traces or raw database errors to the browser.

## Python worker

One process runs a loop: claim a job, run its handler, record the result, repeat. Run more copies of the process to handle more load; `SKIP LOCKED` keeps them from colliding.

**The loop**

1. Put back any job stuck in `running` for over 10 minutes.
2. Claim the oldest due `pending` job. None found: sleep 2 seconds.
3. Run `handle_parse` or `handle_explain`.
4. Mark `done`, or record the error and schedule a retry.
5. On SIGTERM, finish the current job, then exit.

**`extract`: the AI reads the report**

- Input: the file bytes and MIME type. PDFs go to the model as documents; photos as images.
- The prompt asks for JSON only, matching `shared/extraction.schema.json`: lab name, report date, and a list of tests, each with `name`, `value`, `unit`, `ref_range_text`, `ref_low`, `ref_high`, `flag_on_report`, `page`, `confidence`.
- Rules in the prompt: copy values exactly as printed; never guess missing values; use the range printed on the report; skip patient details other than lab name and date.
- The response is checked with Pydantic. Invalid JSON gets one repair attempt, then the job fails and retries.
- Each call is logged to `ai_calls` with token counts and the prompt version.

**`normalize`: one name, one unit**

- `catalog.py` lists every supported test: code, display name, aliases, canonical unit, unit conversions, fallback reference ranges, and critical limits.
- Name matching: lowercase, strip punctuation, then exact alias match. No match: keep the row with `test_code = null`; it is shown to the user and explained as "not yet supported."
- Units: convert to the canonical unit when a factor is known (for example creatinine µmol/L ÷ 88.4 = mg/dL). Values written like `<0.5` or `Reactive` stay in `value_text`.

**`rules`: low, normal, high, critical**

- Order: critical limits first (from the catalog), then the report's own range, then the catalog's fallback range by sex.
- Result: `critical_low`, `low`, `normal`, `high`, `critical_high`, or `unknown` (no number or no range).
- Pure functions with no database or AI, so every rule has a unit test.

**`knowledge` and `explain`**

- MVP: `knowledge` looks up `kb_entries` by `test_code` + `direction`. Phase 2 adds vector search for follow-up chat and multi-test patterns.
- `explain` sends the AI the flagged values, age band and sex, and the matched passages, with instructions to use only those passages.
- The AI returns JSON: `title`, `body`, `tips[]`, `doctor_questions[]`. The worker, not the AI, sets `see_doctor` from the flag.
- The summary card is a template built from the counts of each flag and the names of flagged tests. An AI-written overview can be added in Phase 1.

**AI provider interface**

Both `extract` and `explain` call a `Provider` with two methods: `extract(file_bytes, mime) -> dict` and `explain(payload) -> dict`. Set `AI_PROVIDER` to `anthropic` or `mock`. The mock returns a fixed sample report, so the full flow runs without an API key.

## Medical safety

Safety comes from code and reviewed content, not from trusting the AI. The AI writes friendly sentences; it never decides severity, and it never sees a critical value.

| Flag | What the user sees | `see_doctor` | Written by |
| --- | --- | --- | --- |
| `normal` | One line: "Within the normal range." | `none` | Template |
| `low` / `high` | What the test measures, what this can be linked to, 2–4 everyday tips, questions for the doctor | `routine` (or `soon` if 3+ tests in one panel are out of range) | AI, from reviewed passages |
| `critical_low` / `critical_high` | Red banner: "This value is far outside the usual range. Please contact a doctor today." No lifestyle tips | `urgent` | Clinician-written template |
| `unknown` | "We can't interpret this value yet. Ask your doctor about it." | `routine` | Template |

**Hard rules**

- No medicine names, doses or supplements with amounts. The output check blocks a list of common drug names and dose patterns such as `mg`, `tablet` or `twice daily`; a blocked output is replaced with the reviewed passage text.
- No diagnosis language. Write "can be linked to" or "is sometimes seen with"; never "you have." The checker blocks phrases such as "you have" and "diagnosed with."
- Every explanation shows its sources and the line: "This is general information, not medical advice. Please discuss your results with a doctor."
- Pregnancy and users under 18: the MVP only shows values and flags for them, with no tips, and recommends a doctor.
- Every AI output and its prompt version is stored, so any explanation can be audited later.

**The knowledge base**

- Built from MedlinePlus, WHO and ICMR material, rewritten in plain language: one entry per test and direction for the six MVP panels (about 60 entries).
- A doctor reviews and signs off every entry and every critical limit before launch (`reviewed_by`, `reviewed_at`). Unreviewed entries are never shown.
- Changes create a new `version`; old explanations keep pointing to the version they used.

**Open question:** we still need a named clinical advisor to approve the critical limits in `catalog.py`. The values in the code today are placeholders.

## Security, privacy and compliance

Lab reports are sensitive personal data. India's DPDP Rules were notified on 14 November 2025, with full compliance due by May 2027 ([source](https://indianinfrastructure.com/2026/01/09/protecting-personal-data-dpdp-rules-set-strong-safeguards-but-some-concerns-remain/)). We build for that from day one rather than retrofitting.

- **Consent:** signup shows a plain notice of what we collect, why, and who processes it (including the AI provider). We store `consent_at`. No consent, no account.
- **Purpose limitation:** report data is used only to explain the report to that user. No advertising, no selling, and no model training without separate opt-in consent.
- **Erasure:** users can delete one report or their whole account from the app (`DELETE /reports/:id`, `DELETE /me`).
- **Location:** database and files in an Indian region (AWS Mumbai or similar). Confirm the AI provider's data handling and retention terms before launch.
- **Encryption:** HTTPS everywhere; storage and database encrypted at rest; files are never public, only streamed through the API to their owner.
- **Logs:** application logs hold ids and status codes, never test values, names or file contents.
- **Breaches:** keep an incident runbook; the rules require prompt notification to the Data Protection Board and affected users.

**Medical-device regulation.** CDSCO issued its final guidance on medical device software on 21 July 2026 ([source](https://natlawreview.com/article/code-compliance-decoding-indias-medical-device-software-guidance)). Software meant to diagnose, monitor, predict, screen for, or directly inform treatment decisions gets closer regulatory scrutiny ([source](https://cliniexperts.com/?p=77049)). We position the app as education ("understand your report") and avoid diagnostic claims in the product and in marketing. Get a regulatory lawyer's opinion before public launch.

## Repo, local dev and deployment

One repository, three apps, one shared database schema.

```
medreport/
  docker-compose.yml        Postgres (pgvector), MinIO, api, worker, web
  .env.example
  db/migrations/            numbered .sql files, applied by the api
  shared/extraction.schema.json
  apps/web/                 Next.js + Tailwind
  services/api/             Node + TypeScript + Fastify
  services/worker/          Python 3.11 worker
    worker/main.py          job loop
    worker/handlers.py      parse + explain
    worker/extract.py  normalize.py  rules.py  catalog.py
    worker/knowledge.py  explain.py  safety.py
    worker/providers/       anthropic.py, mock.py
    tests/
```

**Run it locally**

1. Copy `.env.example` to `.env`. Leave `AI_PROVIDER=mock` to start without an API key.
2. `docker compose up --build`.
3. Open the web app at `http://localhost:3000`, sign up, upload any PDF or image. The mock provider returns a sample report.
4. To use real AI, set `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY`.

**Deployment (MVP)**

| Piece | Where | Notes |
| --- | --- | --- |
| Web | Vercel, or a container next to the API | Set `NEXT_PUBLIC_API_URL` |
| API | One container (Render, Railway, or AWS ECS in Mumbai) | Runs migrations on start |
| Worker | One container, scale to more when the queue grows | No public port |
| Postgres | Managed Postgres 16 with pgvector (AWS RDS Mumbai or similar) | Daily backups |
| Files | S3 in ap-south-1 | Private bucket, encryption on |

**Quality checks before each release:** API and worker unit tests pass; extraction accuracy on the labelled report set does not drop; a sample of 20 explanations is reviewed by the clinical advisor.

## Roadmap and ownership

Phase 0 is the code skeleton delivered with this doc. Each phase ends at a gate; we don't start the next phase until the gate is met.

&#91;embedded content: roadmap · 4 phases, 3 gates\]

Phase 1 is the real product: real AI extraction, the review screen and reviewed explanations for six panels.

**Who builds what**

| Role | Owns | Phase 1 work |
| --- | --- | --- |
| Frontend developer | `apps/web` | Review screen with the report image beside the form; explanation cards; mobile layout |
| Node developer | `services/api`, `db/migrations` | Auth hardening, upload checks, rate limits, account deletion |
| Python / AI developer | `services/worker`, `shared/` | Real extraction prompt, catalog for 6 panels, unit conversions, explain prompt, safety checker, accuracy test set |
| Clinical advisor | `catalog.py` critical limits, `kb_entries` | Write or approve \~60 knowledge entries and all critical limits; review 20 sample explanations |
| Product owner (you) | Scope, test reports, compliance | Collect \~200 real reports from major labs (with consent), engage a lawyer, define launch criteria |

**Open questions**

- Which AI provider do we commit to, after comparing accuracy and cost on our test set?
- Who is our clinical advisor?
- Do we need Hindi in Phase 1, or can it wait for Phase 2?
