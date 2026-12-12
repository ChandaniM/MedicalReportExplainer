# Medical Report Explainer

**Upload a lab report (PDF or photo) and get a plain-language explanation of every test, written only from trusted medical sources, with the source shown for each one.**

> Built with React, TypeScript, Express 5, Google Gemini, Qdrant, Ollama, LocalStack and Docker. It uses retrieval-augmented generation (RAG) over the public-domain [MedlinePlus](https://medlineplus.gov/lab-tests/) lab-test library.

![Demo: sign up, upload a lab report, check what was read, get the explanation with sources, and ask a question](docs-assets/demo.gif)

*The demo uses [`samples/sample-lab-report.pdf`](samples/sample-lab-report.pdf), a made-up report for a fictional patient. Sped up 1.6 times; the real wait is about 10 seconds to read the report and 20 seconds to explain it.*

**Run it yourself:** one command, everything in Docker ([how](#run-everything-with-docker-one-command)) · **Author:** [Chandani Mourya](https://github.com/ChandaniM)

---

## Contents

- [Run everything with Docker (one command)](#run-everything-with-docker-one-command)
- [In one minute (no tech knowledge needed)](#in-one-minute-no-tech-knowledge-needed)
- [What the user sees](#what-the-user-sees)
- [How it keeps answers trustworthy](#how-it-keeps-answers-trustworthy)
- [The big picture](#the-big-picture)
- [What happens when you press "Explain"](#what-happens-when-you-press-explain)
- [How the medical library is built](#how-the-medical-library-is-built)
- [Where everything runs](#where-everything-runs)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Running it without Docker (for development)](#running-it-without-docker-for-development)
- [Recording the demo](#recording-the-demo)
- [API](#api)
- [Tests](#tests)
- [Status](#status)
- [Words used in this README](#words-used-in-this-readme)
- [What I learned](#what-i-learned)
- [Disclaimer](#disclaimer)

---

## Run everything with Docker (one command)

**You need:** Docker Desktop and a free [Gemini API key](https://aistudio.google.com/apikey). Nothing else is installed on your computer: Node, the database, the storage and the AI embedding model all run in containers.

**First time only**, put your Gemini key in a `.env` file next to `docker-compose.yml`:

```bash
cp .env.example .env      # then open .env and paste your key after GEMINI_API_KEY=
```

**Then one command runs the whole application:**

```bash
docker compose up --build
```

Open **http://localhost:8080**, create an account, and upload a report. To try it without a real report, use [`samples/sample-lab-report.pdf`](samples/sample-lab-report.pdf).

`.env` is gitignored, so your key is never committed. If the key is missing, Docker stops at once with a message saying so. Login sessions use a local-only secret by default; set `JWT_SECRET` in `.env` before anyone else can reach the app.

**What starts:**

```mermaid
flowchart LR
    browser(["Your browser<br/>localhost:8080"])

    subgraph docker["docker compose up"]
        frontend["frontend<br/>nginx + React app"]
        backend["backend<br/>Express API"]
        setup["knowledge-setup<br/>one-time job"]
        localstack[("localstack<br/>S3: reports, users")]
        qdrant[("qdrant<br/>medical library")]
        ollama["ollama<br/>nomic-embed-text"]
    end

    gemini(["Google Gemini API"])
    medline(["medlineplus.gov"])

    browser --> frontend
    frontend -- "/api, same site" --> backend
    backend --> localstack
    backend -- "find passages" --> qdrant
    backend -- "embed searches" --> ollama
    backend -- "cleaned data only" --> gemini
    setup -- "1. download pages" --> medline
    setup -- "2. embed" --> ollama
    setup -- "3. store passages" --> qdrant
```

| Container | What it does | Kept between restarts |
| --- | --- | --- |
| `frontend` | Serves the React app with nginx and forwards `/api` to the backend, so the login cookie stays on one site | No data |
| `backend` | The Express API: login, uploads, explanations, chat, safety and privacy rules | No data (everything is stored in S3) |
| `localstack` | A local copy of Amazon S3. Stores uploaded files, their JSON, chats and user accounts | `localstack-data` volume |
| `qdrant` | The vector database holding the medical library (about 2,800 passages) | `qdrant-data` volume |
| `ollama` | Free local embedding model, so library searches never leave your computer | `ollama-data` volume |
| `knowledge-setup` | Runs at each start, then stops: downloads the model, collects the 303 MedlinePlus pages, and embeds them. Anything already done is skipped | `knowledge-pages` volume |

The first start takes several minutes, while the embedding model (about 270 MB) and the MedlinePlus pages download and the library is built. You can use the app meanwhile; explanations show their sources once `knowledge-setup` has finished (`docker compose logs -f knowledge-setup`). Later starts skip everything that is already done and take seconds.

Only port 8080 on your own machine is opened for the app. Stop everything with `docker compose down`; add `-v` to also delete the stored reports, accounts and library.

---

## In one minute (no tech knowledge needed)

Lab reports are written for doctors. Patients get a page of numbers, units and ranges, then search each test name online, where answers are mixed, confusing or scary. A general chatbot can explain a report, but it can also make things up, and you can't see where its answer came from.

This app works like **a careful assistant with a trusted medical library**:

1. **You create an account and upload your report.** Only you can see the reports you upload. The app reads every test: name, value, unit and normal range.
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
| **A privacy filter cleans everything sent to the AI for explanations and chat.** The patient's name, id, phone, email, address, date of birth and doctor are removed with their keys; only age, sex and the results are kept. Names and phone numbers typed into a chat question are removed too. Results themselves are never changed. | Health data should leave the server as little as possible. The app still shows you your own details; only the AI never gets them. |
| **Each user sees only their own reports.** Login is email and password; passwords are stored only as bcrypt hashes, and the session is an httpOnly cookie. Opening someone else's report answers "not found". | A lab report is private health data. |
| **Uploads are checked by file signature**, not only by extension. | A renamed file is rejected. |
| **Food tips are labelled as general suggestions.** | They are the only text not taken from a medical source, so they are marked that way. |
| **No diagnosis, in either direction.** The app never says "you have kidney stones", and never says "you don't have kidney stones", "your kidneys are fine" or "nothing to worry about". Code removes any such sentence, in English or Hindi. | Only a doctor can say whether someone has a condition, after looking at the whole person. |
| **No medicines.** The app never names, doses or recommends a medicine, supplement or herbal remedy, and never says to start, stop or change one. Code removes any such sentence. | Choosing or changing a medicine is the doctor's decision. One wrong line could harm someone. |
| **Critical values are flagged by code.** Results far outside the range (for example potassium above 6.2 mmol/L or haemoglobin below 7 g/dL) get an "Urgent" badge and a banner: contact a doctor today, call 112 or 108 if very unwell. They get no food or habit tips. | A dangerous result must never look like an ordinary "High". The limits are a draft for a doctor to approve. |
| **Sensitive results are never sent to the AI.** HIV, hepatitis, syphilis, pregnancy, cancer-marker and genetic results get a calm, fixed note (for example, a reactive screening test always needs a confirmatory test) and a neutral "Talk to your doctor" label. Chat questions about them get a fixed reply. | These results can change a life and need a private conversation with a doctor. Sending less health data to the AI also follows the DPDP Act's data-minimisation principle. |
| **Emergencies and self-harm get fixed replies, with no AI.** Chest pain or breathlessness gets 112 and 108; self-harm gets Tele-MANAS 14416. | In a crisis the reply must be instant and always the same. |

---

## The big picture

![System overview: the browser talks to the frontend (nginx), which forwards /api to the backend; login and the owner check come first; the backend uses LocalStack S3, Ollama and Qdrant; explanations and chat reach Gemini only through the privacy filter, while reading a report sends the whole file](docs-assets/diagrams/system-overview.svg)

*Drawn from the current code. Everything inside the box runs in Docker on your machine; only Gemini and medlineplus.gov are outside. Red dashed arrows are data leaving your machine.*

The same picture as editable text:

```mermaid
flowchart TB
    user(["User's browser"])

    subgraph app["The app (Docker)"]
        fe["Frontend<br/>React + nginx"]
        api["Backend API<br/>Express 5 · /api/v1<br/>login, rules, privacy filter"]
        setup["knowledge-setup<br/>one-time job"]
        ollama["Ollama<br/>nomic-embed-text<br/>free, local embeddings"]
        s3[("LocalStack S3<br/>reports, chats, users")]
        qdrant[("Qdrant<br/>medical library<br/>≈2,800 passages")]
    end

    gemini(["Google Gemini<br/>reads reports, writes explanations,<br/>answers questions"])
    medline(["medlineplus.gov"])

    user --> fe -- "/api" --> api
    api --> s3
    api --> ollama
    api --> qdrant
    api -- "whole file (reading)<br/>cleaned data (explain, chat)" --> gemini

    setup -- "download pages" --> medline
    setup --> ollama
    setup -- "store passages" --> qdrant
```

There are **two separate jobs**:

1. **Answering users** (top): log in → upload → read → review → explain → ask.
2. **Building the medical library** (bottom): collect MedlinePlus pages → turn them into searchable passages → store them.

They meet in one place: the **Qdrant medical library**. Only Gemini and medlineplus.gov are outside your machine.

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
    API->>R: Is each value normal, high or low? Critical or sensitive?
    loop For each test
        API->>O: Turn the test name into numbers (embedding)
        API->>Q: Find the matching passages (name first, then meaning)
    end
    API->>API: Privacy filter: remove name, id, phone, doctor
    API->>G: Explain these tests using ONLY these passages
    G-->>API: Explanation + which passages it used
    API->>API: Check every citation is real; remove diagnosis and medicine claims
    API->>S3: Save the explanation
    loop Every few seconds
        FE->>API: GET /reports/:id/explanation
    end
    API-->>FE: Explanation with sources
    FE-->>U: Show results
```

Long AI work runs **in the background**. The page asks "is it ready?" every few seconds and shows progress, so the browser never waits on one long request.

---

## How the medical library is built

The library is built from all **303 MedlinePlus lab-test pages**, split into about **2,800 passages**. The `knowledge-setup` container does it the first time you run `docker compose up`.

```mermaid
flowchart LR
    J["knowledge-setup<br/>container"] -- "1. download pages<br/>(1 per second)" --> M(["medlineplus.gov"])
    J -- "2. save cleaned pages" --> F[("knowledge-pages volume<br/>one JSON per page")]
    J -- "3. split + embed" --> O["Ollama<br/>nomic-embed-text"]
    J -- "4. store passages" --> V[("Qdrant<br/>library")]
```

**In plain words:**

1. **It downloads every MedlinePlus lab-test page**, politely, one per second, and only pages under `/lab-tests/` (allowed by MedlinePlus's robots.txt).
2. **It cleans each page and saves it** as JSON in the `knowledge-pages` volume. Pages already saved are skipped.
3. **It splits each page into passages** and turns each passage into 768 numbers with **Ollama**, a free embedding model running in its own container. These numbers let the app find passages by meaning.
4. **It stores the passages in Qdrant.** A page whose content and model have not changed (checked by a fingerprint, or hash) is skipped, so running the job again takes seconds.

**To refresh the library** with the latest MedlinePlus pages, download them again and re-embed the ones that changed:

```bash
docker compose run --rm knowledge-setup sh -c "node dist/scripts/kbCollect.js --refresh && node dist/scripts/kbIngest.js"
```

**Why it's built this way:**

| Choice | Reason |
| --- | --- |
| **One model builds the library and searches it.** | Embeddings from different models can't be compared, so the job and the app both use Ollama. |
| **Ollama instead of a paid or limited embedding API.** | It's free with no daily limit, and the library text and users' searches never leave the machine. Gemini is used only for writing text. |
| **Only changed pages are re-embedded.** | A refresh costs almost nothing once the library is full. |
| **The app works while the library is being built.** | Tests without a matching passage get "ask your doctor" instead of an explanation, never a guess. |

---

## Where everything runs

Everything runs on your machine with `docker compose up`, except Gemini (Google's API) and the MedlinePlus pages the library job downloads.

| Part | Container | Notes |
| --- | --- | --- |
| Frontend | `frontend` (nginx, port 8080) | Forwards `/api` to the backend, so the login cookie stays on one site |
| Backend API | `backend` | Background jobs (reading, explaining) run inside it; their status is saved in S3, so a restart never loses track |
| Report files, chats, user accounts | `localstack` (local S3) | Kept in the `localstack-data` volume |
| Medical library | `qdrant` | Kept in the `qdrant-data` volume |
| Embeddings | `ollama` | Kept in the `ollama-data` volume |
| Filling the library | `knowledge-setup` | Runs once, then stops |
| Gemini | Google's API | Use the **paid tier** for real patients' reports: on the free tier, Google may use what you send to improve its products |

---

## Tech stack

| Area | Tools |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, TanStack Query, Zod |
| Backend | Node.js, Express 5, TypeScript, Multer, Zod, Helmet, express-rate-limit |
| AI | Google Gemini: reading reports, writing explanations, answering questions |
| RAG | Qdrant (vector database), Ollama `nomic-embed-text` (embeddings), Cheerio (page parsing) |
| Storage | S3 API (LocalStack in Docker) |
| Testing | Vitest, Supertest, React Testing Library |
| Login | bcrypt (password hashes), jose (signed session cookie) |
| Dev | Docker and Docker Compose (whole app), Playwright (demo recording) |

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
                        ingesting pages into Qdrant
      rules/            test status, critical values, sensitive tests,
                        no-diagnosis and no-medicine rules, privacy filter
      storage/          S3 or local file storage for reports and users
      auth.service.ts   sign-up, login, session tokens
    middleware/         login and report-owner checks, request id, upload checks, error handler
    scripts/            knowledge library CLI (init, collect, ingest, search)
  tests/
  Dockerfile            backend image
Frontend/
  src/
    features/           auth, upload, review, explanation (page + tests per feature)
    components/         shared UI (for example the Sources list)
    hooks/              data fetching and polling
    services/           API client
  docker/nginx.conf     serves the app and forwards /api to the backend
  Dockerfile            frontend image
samples/                a fictional lab report for trying the app
tools/demo/             scripts that make the sample PDF and record the demo GIF
docs-assets/            images used in this README
docker-compose.yml      the whole app: frontend, backend, LocalStack, Qdrant, Ollama, library setup
```

---

## Running it without Docker (for development)

For day-to-day coding with instant reloads, run the backend and frontend with npm and only the services in Docker. **You need:** Node.js 20+, Docker Desktop and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
# 1. Start the services only
docker compose up -d localstack qdrant ollama
```

```bash
# 2. Backend
cd Backend
cp .env.example .env        # add GEMINI_API_KEY and JWT_SECRET; keep EMBEDDING_PROVIDER=ollama
npm install
npm run dev                 # http://localhost:4000
```

The example settings use LocalStack for storage (`S3_ENDPOINT=http://localhost:4566`). If you point the backend at real AWS S3 instead, it uses your `aws login` session, which expires after a few hours: requests then fail with "Your session has expired". Run `aws login` again, or use LocalStack.

```bash
# 3. Frontend (new terminal)
cd Frontend
cp .env.example .env
npm install
npm run dev                 # http://localhost:5173
```

**Filling the library:** run `docker compose run --rm knowledge-setup`, or from `Backend/` run `npm run kb:init`, `npm run kb:collect` and `npm run kb:ingest`. Both do the same steps.

Check retrieval from the command line: `npm run kb:search -- "hemoglobin"`.

---

## Recording the demo

The GIF at the top is made by a script, so it can be recorded again after any change. Everything runs in Docker (Playwright for the browser, ffmpeg for the GIF), and only the fictional sample report is used.

```bash
# With the app running (docker compose up), from the project root:

# 1. Make the sample PDF from samples/sample-lab-report.html (only needed after editing it)
docker run --rm -v "$PWD":/work -w /work mcr.microsoft.com/playwright:v1.66.0-noble \
  sh -c "cd tools/demo && npm install --silent && cd /work && node tools/demo/make-sample-pdf.mjs"

# 2. Record: sign up, upload, review, explain, ask a question (saves tools/demo/out/demo.webm)
docker run --rm --network medicalreportexplainer_default -v "$PWD":/work -w /work \
  mcr.microsoft.com/playwright:v1.66.0-noble node tools/demo/record-demo.mjs

# 3. Turn the video into docs-assets/demo.gif (1.6x speed, 8 frames per second, 800 px wide)
docker run --rm -v "$PWD":/work -w /work linuxserver/ffmpeg:latest -y -i tools/demo/out/demo.webm \
  -filter_complex "setpts=PTS/1.6,fps=8,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" \
  docs-assets/demo.gif
```

The recording uses your Gemini key for one real upload, explanation and question.

---

## API

**Login** routes are under `/api/v1/auth`:

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/signup` | Create an account (`{ email, password }`) and log in |
| `POST` | `/login` | Log in; sets the httpOnly session cookie |
| `POST` | `/logout` | Log out; clears the cookie |
| `GET` | `/me` | The logged-in user |

**Report** routes are under `/api/v1/reports`. Every one needs a login, and only the user who uploaded a report can use its routes; anyone else gets `404`.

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
cd Backend && npm test              # 291 tests: rules, privacy filter, login, job status, retrieval, API routes
cd Frontend && npm test             # 35 tests: login, upload, review and explanation pages
```

---

## Status

**Built and working:**
- The whole app in Docker with one command, including the medical library
- Login, with each user's reports private to them
- The privacy filter and the safety rules (no diagnosis, no medicines, critical values, sensitive tests, crisis replies)
- Upload, reading, review and editing of reports
- Explanations and follow-up questions written only from the medical library, with sources and checked citations
- The status rules engine, and name-first matching for Indian report names
- The medical library job: MedlinePlus → Ollama → Qdrant, all in Docker

**Known gaps:**
- [ ] Reading a report still sends the whole file to Gemini, so Gemini sees the details printed on it. The privacy filter covers explanations and chat only.
- [ ] No password reset or email verification yet.

**Later:**
- [ ] Host it online (the same containers can run on any server with Docker)
- [ ] Switch Gemini to the paid tier for real users' reports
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
| **S3** | Amazon's file storage. The app uses its API, served locally by LocalStack. |
| **LocalStack** | A program that copies AWS services (here only S3) on your own machine, with no AWS account. |
| **Docker / container** | A packaged program with everything it needs, so it runs the same on any computer. `docker compose` starts several containers together. |
| **nginx** | A small web server. Here it serves the React app and forwards `/api` calls to the backend. |

---

## What I learned

- Grounding an AI properly takes more than adding a vector database. Deciding what the **code** owns (status, citation checks, refusing without a source) mattered more than the prompt.
- Long AI calls need an async flow (start, then poll) and clear progress states in the UI.
- **The model that builds the library must be the same model that searches it.** Sharing one free Gemini key between the library job and the app used up the app's daily quota. Moving all embeddings to Ollama fixed it for good.
- Personal data needs a filter in code, not just a prompt rule: the privacy filter removes names and ids before any request leaves the server.
- Putting every part in Docker made the whole app start with one command, and removed cloud credentials (and their expiring sessions) from local development.

---

## Disclaimer

This project is for learning and information only. It does not give medical advice. Always talk to a qualified doctor about your results. Health information comes from [MedlinePlus](https://medlineplus.gov/) (U.S. National Library of Medicine).
