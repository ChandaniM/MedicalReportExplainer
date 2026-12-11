# Medical Report Explainer

**Upload a lab report (PDF or photo) and get a plain-language explanation of every test, written only from trusted medical sources, with the source shown for each one.**

> Built with React, TypeScript, Express 5, Google Gemini, Qdrant, Ollama and AWS (S3, SQS, Lambda, EventBridge). It uses retrieval-augmented generation (RAG) over the public-domain [MedlinePlus](https://medlineplus.gov/lab-tests/) lab-test library.

<!-- Add a screenshot or a 20-second GIF of upload -> review -> explanation here. -->
<!-- ![Demo](docs/demo.gif) -->

**Live demo:** _coming soon_ · **Author:** [Chandani Mourya](https://github.com/ChandaniM)

---

## Contents

- [In one minute (no tech knowledge needed)](#in-one-minute-no-tech-knowledge-needed)
- [What the user sees](#what-the-user-sees)
- [How it keeps answers trustworthy](#how-it-keeps-answers-trustworthy)
- [The big picture](#the-big-picture)
- [What happens when you press "Explain"](#what-happens-when-you-press-explain)
- [How the medical library is built and kept fresh](#how-the-medical-library-is-built-and-kept-fresh)
- [Where everything runs](#where-everything-runs)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Running it locally](#running-it-locally)
- [API](#api)
- [Tests](#tests)
- [Status and next step: deployment](#status-and-next-step-deployment)
- [Words used in this README](#words-used-in-this-readme)
- [What I learned](#what-i-learned)
- [Disclaimer](#disclaimer)

---

## In one minute (no tech knowledge needed)

Lab reports are written for doctors. Patients get a page of numbers, units and ranges, then search each test name online, where answers are mixed, confusing or scary. A general chatbot can explain a report, but it can also make things up, and you can't see where its answer came from.

This app works like **a careful assistant with a trusted medical library**:

1. **You upload your report.** The app reads every test: name, value, unit and normal range.
2. **You check what it read** and fix anything it got wrong.
3. **For each test, it looks up the matching page** in its own library of official MedlinePlus pages, from the U.S. National Library of Medicine.
4. **It explains each result in simple words, using only that page**, and shows you the source. If the library has nothing on a test, it says "ask your doctor" instead of guessing.
5. **You can ask follow-up questions**, which are answered from the same library.

Whether a value is **high, low or normal** is decided by plain code that compares the number with its range, not by the AI.

---

## What the user sees

```mermaid
flowchart LR
    A["Upload<br/>PDF, JPG or PNG"] --> B["Reading<br/>AI extracts every test"]
    B --> C["Review<br/>fix any wrong value"]
    C --> D["Explaining<br/>library lookup + AI writing"]
    D --> E["Explanation<br/>status, meaning, sources"]
    E --> F["Ask a question<br/>answered from the library"]
```

Each explained test shows:
- its **status** (normal, high, low or abnormal)
- **what the test is** and **what the result may mean**, with a **Sources** line linking to MedlinePlus
- **questions to ask your doctor**
- **vegetarian and non-vegetarian food tips**, clearly labelled *"General suggestions, not from a medical source"*

A disclaimer is always shown: this is information, not medical advice.

---

## How it keeps answers trustworthy

This is the part designed most carefully:

| Decision | Why |
| --- | --- |
| **Status is decided by code, not the AI.** A rules engine reads ranges such as `12 - 15 g/dL`, `< 200` or `> 40` and compares values. | An AI should not decide whether a number is high. Code is predictable and tested. |
| **The AI only writes from library passages.** Each passage gets an id (`s1`, `s2`, ...), and the AI must say which ones it used. | Every sentence can be traced back to its source. |
| **Citations are checked by code afterwards.** | A test whose explanation cites nothing it was given is not trusted. |
| **No trusted source means no explanation.** | "I don't have trusted information, ask your doctor" is better than a guess. |
| **Tests are matched by name first** (with Indian report names such as *Hb*, *SGPT* and *TLC*), then by meaning. | Matching by meaning alone mixed up *Hb* with *Haptoglobin*. |
| **Only age, sex and results are sent to the AI**, never the patient's name or id. | Health data should leave the server as little as possible. |
| **Uploads are checked by file signature**, not only by extension. | A renamed file is rejected. |
| **Food tips are labelled as general suggestions.** | They are the only text not taken from a medical source, so they are marked that way. |
| **No diagnosis, in either direction.** The app never says "you have kidney stones", and never says "you don't have kidney stones", "your kidneys are fine" or "nothing to worry about". Code removes any such sentence, in English or Hindi. | Only a doctor can say whether someone has a condition, after looking at the whole person. |
| **No medicines.** The app never names, doses or recommends a medicine, supplement or herbal remedy, and never says to start, stop or change one. Code removes any such sentence. | Choosing or changing a medicine is the doctor's decision. One wrong line could harm someone. |
| **Critical values are flagged by code.** Results far outside the range (for example potassium above 6.2 mmol/L or haemoglobin below 7 g/dL) get an "Urgent" badge and a banner: contact a doctor today, call 112 or 108 if very unwell. They get no food or habit tips. | A dangerous result must never look like an ordinary "High". The limits are a draft for a doctor to approve. |
| **Sensitive results are never sent to the AI.** HIV, hepatitis, syphilis, pregnancy, cancer-marker and genetic results get a calm, fixed note (for example, a reactive screening test always needs a confirmatory test) and a neutral "Talk to your doctor" label. Chat questions about them get a fixed reply. | These results can change a life and need a private conversation with a doctor. Sending less health data to the AI also follows the DPDP Act's data-minimisation principle. |
| **Emergencies and self-harm get fixed replies, with no AI.** Chest pain or breathlessness gets 112 and 108; self-harm gets Tele-MANAS 14416. | In a crisis the reply must be instant and always the same. |

---

## The big picture

```mermaid
flowchart TB
    user(["User's browser"])

    subgraph app["The app"]
        fe["Frontend<br/>React + Vite"]
        api["Backend API<br/>Express 5 · /api/v1"]
        worker["Ingest worker<br/>runs inside the backend"]
        ollama["Ollama<br/>nomic-embed-text<br/>free, local embeddings"]
    end

    subgraph ai["Google"]
        gemini["Gemini<br/>reads reports, writes explanations, answers questions"]
    end

    subgraph db["Qdrant Cloud"]
        qdrant[("Medical library<br/>≈2,800 passages")]
    end

    subgraph aws["AWS · ap-southeast-2"]
        reports[("S3: reports bucket<br/>uploads + their JSON")]
        kb[("S3: knowledge bucket<br/>MedlinePlus pages")]
        sqs["SQS: kb-ingest<br/>'new page' messages"]
        dlq["SQS: kb-ingest-failed<br/>safety net"]
        lambda["Lambda: kb-refresh<br/>collects MedlinePlus pages"]
        sched["EventBridge Scheduler<br/>runs it on a timetable"]
    end

    medline(["medlineplus.gov"])

    user --> fe --> api
    api --> reports
    api --> gemini
    api --> ollama
    api --> qdrant

    sched --> lambda
    lambda --> medline
    lambda --> kb
    kb -- "new or changed page" --> sqs
    sqs -. "fails 5 times" .-> dlq
    worker -- "pulls messages" --> sqs
    worker -- "reads page" --> kb
    worker --> ollama
    worker --> qdrant
```

There are **two separate jobs**:

1. **Answering users** (top): upload → read → review → explain → ask.
2. **Keeping the medical library up to date** (bottom): collect MedlinePlus pages → turn them into searchable passages → store them.

They meet in one place: the **Qdrant medical library**.

---

## What happens when you press "Explain"

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant FE as Frontend
    participant API as Backend
    participant S3 as S3 reports
    participant R as Rules engine
    participant O as Ollama
    participant Q as Qdrant library
    participant G as Gemini

    U->>FE: Press "Explain"
    FE->>API: POST /reports/:id/explain
    API-->>FE: "processing"
    API->>S3: Read the reviewed report
    API->>R: Is each value normal, high or low?
    loop For each test
        API->>O: Turn the test name into numbers (embedding)
        API->>Q: Find the matching passages (name first, then meaning)
    end
    API->>G: Explain these tests using ONLY these passages
    G-->>API: Explanation + which passages it used
    API->>API: Check every citation is real
    API->>S3: Save the explanation
    loop Every few seconds
        FE->>API: GET /reports/:id/explanation
    end
    API-->>FE: Explanation with sources
    FE-->>U: Show results
```

Long AI work runs **in the background**. The page asks "is it ready?" every few seconds and shows progress, so the browser never waits on one long request.

---

## How the medical library is built and kept fresh

The library is built from all **303 MedlinePlus lab-test pages**, split into about **2,800 passages**.

```mermaid
flowchart LR
    S["EventBridge<br/>Scheduler"] --> L["Lambda<br/>kb-refresh"]
    L -- "1. download pages<br/>(1 per second)" --> M(["medlineplus.gov"])
    L -- "2. save only new or<br/>changed pages" --> K[("S3<br/>knowledge bucket")]
    K -- "3. 'new file' message" --> Q["SQS<br/>kb-ingest"]
    Q -. "after 5 failed tries" .-> D["SQS<br/>kb-ingest-failed"]
    W["Backend<br/>ingest worker"] -- "4. asks: anything new?" --> Q
    W -- "5. read the page" --> K
    W -- "6. split + embed" --> O["Ollama<br/>nomic-embed-text"]
    W -- "7. store passages" --> V[("Qdrant<br/>library")]
```

**In plain words:**

1. **On a timetable, AWS wakes up a small program (the Lambda).** It downloads every MedlinePlus lab-test page, politely, one per second.
2. **It cleans each page and saves it to S3**, a file store in the cloud. A page that hasn't changed since last time isn't saved again. It recognises this by a fingerprint (hash) of the content.
3. **Each time a page is saved, S3 drops a note in a queue (SQS):** "this page is new".
4. **The backend's worker checks the queue every 20 seconds**, takes one note and reads that page.
5. **It splits the page into passages** and turns each passage into 768 numbers with **Ollama**, a free embedding model running next to the backend. These numbers let the app find passages by meaning.
6. **It stores the passages in Qdrant**, replacing that page's old ones, and removes the note from the queue.
7. **If something goes wrong** (for example Ollama is restarting), the note stays in the queue and is tried again. After 5 failed tries it moves to a separate "failed" queue, so one bad page never blocks the rest.

**Why it's built this way:**

| Choice | Reason |
| --- | --- |
| **The Lambda uses no AI key.** | It only collects pages. Embedding happens in one place (the backend), so the library and the search always use **the same model**: numbers from different models can't be compared. |
| **Ollama instead of a paid or limited embedding API.** | It's free with no daily limit, and the library and the app's searches share it. Gemini is used only for writing text. |
| **The backend pulls from the queue; nothing pushes to it.** | No webhook means no open door into the server: the backend only makes outgoing requests. If it's switched off, notes wait in the queue for up to 14 days. |
| **Two S3 buckets.** | Users' reports are private health data, and MedlinePlus pages are public. Keeping them apart means a mistake on the library side can never touch a report. |
| **Only changed pages are saved and re-embedded.** | A weekly refresh costs almost nothing once the library is full. |

---

## Where everything runs

| Part | On a developer's computer | When deployed |
| --- | --- | --- |
| Frontend | `npm run dev` (Vite, port 5173) | Static hosting (for example S3 + CloudFront, or Vercel) |
| Backend API + ingest worker | `npm run dev` (port 4000) | A small cloud server running Docker |
| Ollama (embeddings) | Docker Compose | A container next to the backend |
| Qdrant (library) | Qdrant Cloud, or Docker Compose | Qdrant Cloud (free tier is enough) |
| Report files | S3 reports bucket (or LocalStack) | S3 reports bucket |
| Knowledge pages | S3 knowledge bucket | Same |
| Queue | SQS `kb-ingest` + `kb-ingest-failed` | Same |
| Page collector | Lambda `kb-refresh` | Same, on a weekly schedule |
| Gemini | Free API key | **Paid tier** (on the free tier, Google may use what you send to improve its products) |

### AWS resources (region `ap-southeast-2`)

| Resource | Name | Purpose |
| --- | --- | --- |
| S3 bucket | `medical-report-explainer-<account-id>` | Users' uploaded reports and their JSON |
| S3 bucket | `medical-knowledge-<account-id>` | Cleaned MedlinePlus pages (`knowledge/medlineplus/*.json`) |
| SQS queue | `kb-ingest` | One message per new or changed page; only the knowledge bucket may send |
| SQS queue | `kb-ingest-failed` | Messages that failed 5 times |
| Lambda | `kb-refresh` | Collects pages ([details](lambda/kb-refresh/README.md)) |
| EventBridge schedule | `kb-refresh-daily` | Runs the Lambda (paused until deployment; weekly after) |
| IAM role | `kb-refresh-scheduler` | Lets the schedule start the Lambda, nothing else |

---

## Tech stack

| Area | Tools |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, TanStack Query, Zod |
| Backend | Node.js, Express 5, TypeScript, Multer, Zod, Helmet, express-rate-limit |
| AI | Google Gemini: reading reports, writing explanations, answering questions |
| RAG | Qdrant (vector database), Ollama `nomic-embed-text` (embeddings), Cheerio (page parsing) |
| Cloud | AWS S3, SQS, Lambda, EventBridge Scheduler, IAM; Qdrant Cloud |
| Testing | Vitest, Supertest, React Testing Library |
| Dev | Docker Compose (Ollama, Qdrant, LocalStack) |

---

## Project structure

```text
Backend/
  src/
    controllers/        request handling only
    routes/             URL -> middleware -> controller
    services/
      gemini/           prompts, JSON schemas, Gemini client
      ollama/           Ollama embedding client
      rag/              MedlinePlus fetcher and parser, chunker, embeddings,
                        retrieval, name matching (Indian report names),
                        ingest worker (SQS -> S3 -> Ollama -> Qdrant)
      rules/            test status from value and range
      storage/          S3 or local file storage for reports
    middleware/         request id, upload checks, error handler
    scripts/            knowledge library CLI (init, collect, ingest, search)
  tests/
Frontend/
  src/
    features/           upload, review, explanation (page + tests per feature)
    components/         shared UI (for example the Sources list)
    hooks/              data fetching and polling
    services/           API client
lambda/kb-refresh/      collects MedlinePlus pages into the knowledge bucket
docker-compose.yml      Ollama, Qdrant and LocalStack for local development
```

---

## Running it locally

**You need:** Node.js 20+, Docker Desktop, and a free [Gemini API key](https://aistudio.google.com/apikey). For the queue-based library refresh you also need AWS access (`aws login`).

```bash
# 1. Start Ollama (embeddings) and, if you want a local library, Qdrant
docker compose up -d ollama qdrant
```

```bash
# 2. Backend
cd Backend
cp .env.example .env        # add GEMINI_API_KEY; keep EMBEDDING_PROVIDER=ollama
npm install
npm run dev                 # http://localhost:4000
```

```bash
# 3. Frontend (new terminal)
cd Frontend
cp .env.example .env
npm install
npm run dev                 # http://localhost:5173
```

**Filling the library**, either way:
- **Through AWS (as in production):** set `KB_INGEST_QUEUE_URL` in `Backend/.env` and run the `kb-refresh` Lambda. The worker inside the backend fills Qdrant by itself.
- **Without AWS:** run `npm run kb:init`, `npm run kb:collect` and `npm run kb:ingest` in `Backend/`. These do the same steps from your computer.

Check retrieval from the command line: `npm run kb:search -- "hemoglobin"`.

---

## API

All routes are under `/api/v1/reports`.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/upload` | Upload a report (field `file`) and start reading it |
| `GET` | `/:id` | Get the extracted report |
| `PUT` | `/:id` | Save the user's corrections |
| `POST` | `/:id/explain` | Start the explanation |
| `GET` | `/:id/explanation` | Get the explanation (poll until ready) |
| `GET` `POST` | `/:id/questions` | List or ask follow-up questions |

`GET /health` returns the service status.

---

## Tests

```bash
cd Backend && npm test              # rules, parser, chunker, retrieval, ingest worker, API routes
cd Frontend && npm test             # upload, review and explanation pages
cd lambda/kb-refresh && npm test    # page collection, S3 store, settings
```

---

## Status and next step: deployment

**Built and working:**
- Upload, reading, review and editing of reports
- Explanations and follow-up questions written only from the medical library, with sources and checked citations
- The status rules engine, and name-first matching for Indian report names
- The library pipeline: Lambda → S3 → SQS → ingest worker → Ollama → Qdrant, with no AI key in the Lambda
- Separate S3 buckets for reports and for the library

**Next: deployment**
- [ ] Host the backend, ingest worker and Ollama on a small cloud server, using the server's own AWS role instead of personal credentials
- [ ] Host the frontend and add the live link
- [ ] Switch Gemini to the paid tier for real users' reports
- [ ] Turn the Lambda schedule back on, weekly
- [ ] Give the Lambda its own minimal IAM role (it currently uses a broad shared role)

**Later:**
- [ ] Keep report and job status in a database instead of in memory, so the backend can run on more than one server
- [ ] Track report history to show trends across reports
- [ ] Support Hindi and Marathi explanations
- [ ] Add evaluation tests: sample reports with expected statuses and sources

---

## Words used in this README

| Word | Meaning |
| --- | --- |
| **RAG** (retrieval-augmented generation) | The AI first *looks up* trusted text, then *writes* using only that text. |
| **Embedding** | A list of numbers (here 768) that captures what a piece of text means, so similar texts get similar numbers. |
| **Vector database (Qdrant)** | A database that finds the passages whose numbers are closest to a question's numbers, which means finding text by meaning. |
| **Ollama** | A free program that runs an embedding model on your own machine or server. |
| **S3** | Amazon's file storage in the cloud. |
| **SQS (queue)** | A to-do list in the cloud. One side adds notes and the other takes them off when done. |
| **Dead-letter queue** | A separate list for notes that kept failing, so they can be checked later. |
| **Lambda** | A small program that AWS runs only when needed, so you pay only for the seconds it runs. |
| **EventBridge Scheduler** | An AWS alarm clock that starts the Lambda on a timetable. |
| **Webhook** | One server calling another server directly. Not used here, so nothing on the internet can call into the backend. |

---

## What I learned

- Grounding an AI properly takes more than adding a vector database. Deciding what the **code** owns (status, citation checks, refusing without a source) mattered more than the prompt.
- Long AI calls need an async flow (start, then poll) and clear progress states in the UI.
- **The model that builds the library must be the same model that searches it.** Sharing one free Gemini key between the library job and the app used up the app's daily quota. Moving all embeddings to Ollama, and making the cloud job only *collect* pages, fixed it for good.
- A queue that the backend **pulls** from is safer and more reliable than a webhook that pushes to it.

---

## Disclaimer

This project is for learning and information only. It does not give medical advice. Always talk to a qualified doctor about your results. Health information comes from [MedlinePlus](https://medlineplus.gov/) (U.S. National Library of Medicine).
