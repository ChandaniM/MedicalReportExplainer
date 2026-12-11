# Deploying Medical Report Explainer (free tier)

```
Browser ──> Frontend (static files)          Vercel / Cloudflare Pages / Netlify / GitHub Pages
   │
   └──────> Lambda Function URL (HTTPS) ──> Lambda "medical-report-explainer-prod-api" (Express app)
                                              │  ├─ S3 bucket: uploaded reports + JSON (private, auto-deleted after 30 days)
                                              │  ├─ Gemini: extraction, explanations, chat, search embeddings
                                              │  └─ Qdrant Cloud (free cluster): the MedlinePlus library
                                              └─ background jobs: the API starts an async run of itself
```

Everything AWS-side is in `infra/terraform`. The frontend host only serves the built `Frontend/dist`.

## Why the backend needed small changes for Lambda

| Problem on Lambda | Fix |
| --- | --- |
| Lambda is frozen the moment it answers, so "run Gemini in the background after replying" never finishes. | `BACKGROUND_JOBS=lambda`: the API invokes **itself asynchronously** with the job (`src/services/jobs/backgroundJobs.ts`, `src/lambda.ts`). Locally nothing changes. |
| "Processing / failed" lived in memory, but each poll can hit a different Lambda instance. | Job status is stored next to the report in S3 (`<id>.extraction-status.json`, `<id>.explanation-status.json`). A job stuck longer than the Lambda timeout is reported as `failed`, so the user can retry. This also covers most of plan task **T-009**. |
| Rate limiting saw the proxy's IP. | `TRUST_PROXY_HOPS=1` on Lambda. |
| No Ollama on Lambda. | Lambda uses Gemini embeddings; the library in Qdrant Cloud must be built with the same model (step 1). |
| A Function URL accepts at most 6 MB per request (base64 adds a third). | Upload limit is **4 MB** when deployed (`max_file_size_mb`). |

## What you need

- AWS account, and **AWS CLI v2** updated to a recent version, signed in (`aws configure` or `aws sso login`).
- **Terraform 1.6+** (`brew install terraform`).
- Node 22+.
- A Gemini API key and a **Qdrant Cloud** free cluster (step 1).
- A GitHub repo for the frontend host (Vercel etc. deploy from Git).

## Step 1: Qdrant Cloud library (one time)

1. Create a free cluster at <https://cloud.qdrant.io> (AWS, region `ap-south-1` if offered). Copy its URL and an API key.
2. Fill it with Gemini embeddings from your computer (the 303 pages are already in `Backend/knowledge/medlineplus/`):

   ```bash
   cd Backend
   export EMBEDDING_PROVIDER=gemini QDRANT_URL="https://<cluster>:6333" QDRANT_API_KEY="<key>"
   npm run kb:init
   npm run kb:ingest      # stops cleanly at Gemini's daily limit; run again the next day to continue
   npm run kb:search -- "low hemoglobin"   # quick check
   ```

   Search only uses passages made by the same model, so a library built with Ollama returns nothing on Lambda.

> The free Qdrant cluster is **suspended after 1 week without use** and deleted 3 weeks later. Normal app traffic keeps it awake; if it goes quiet, reactivate it in the Qdrant console.

## Step 2: Deploy the backend (Terraform)

```bash
cd infra/terraform
cp terraform.tfvars.example terraform.tfvars   # fill in keys; keep a placeholder frontend URL for now
cd ../..
bash infra/deploy-backend.sh                     # tests, bundles, terraform apply, then checks /health
```

It prints `api_base_url`, for example `https://abc123.lambda-url.ap-south-1.on.aws/api/v1`.

Creates: Lambda (Node 22, arm64, 512 MB, 5 min), public Function URL, private encrypted reports bucket (HTTPS only, files expire after 30 days), IAM role limited to that bucket and to invoking itself, CloudWatch logs (14 days), and an optional $1 budget email alert.

Offline checks of the plan (no AWS calls): `cd infra/terraform && terraform init && terraform test`.

## Step 3: Deploy the frontend

### Vercel (what you asked for)

1. <https://vercel.com/new> → import the GitHub repo.
2. **Root Directory:** `Frontend`. Framework is detected as Vite (`Frontend/vercel.json` sets the rest).
3. **Environment Variables:**

   | Name | Value |
   | --- | --- |
   | `VITE_API_BASE_URL` | the `api_base_url` output |
   | `VITE_MAX_FILE_SIZE_MB` | `4` |
   | `VITE_REQUEST_TIMEOUT_MS` | `60000` |
   | `VITE_POLL_INTERVAL_MS` | `1500` |
   | `VITE_POLL_TIMEOUT_MS` | `180000` (a cold start adds a few seconds) |

4. Deploy, and copy the production URL (e.g. `https://medical-report-explainer.vercel.app`).

CLI alternative: `cd Frontend && npx vercel --prod` (add the same variables with `npx vercel env add`).

### Step 4: Allow that URL in the API

Put the real URL in `cors_origins` in `terraform.tfvars` and run `terraform apply` again (from `infra/terraform`). Add `"http://localhost:5173"` too if you want your local frontend to use the deployed API.

## Free frontend hosting options

All of these serve a Vite build for free. The frontend is static, so you can switch hosts any time.

| Host | Free plan, in short | Watch out for | Setup here |
| --- | --- | --- | --- |
| **Vercel** (Hobby) | Easiest setup, preview URL per branch | Hobby is for **personal, non-commercial** use only; a business or ads needs Pro | `Frontend/vercel.json` |
| **Cloudflare Pages** | Unlimited bandwidth and requests, 500 builds/month | Build settings are entered in the dashboard | Root `Frontend`, build `npm run build`, output `dist`, env vars as above |
| **Netlify** | Git deploys, previews | Free plan has monthly usage limits; check current terms | `Frontend/netlify.toml` |
| **GitHub Pages** | Free for public repos | Needs a GitHub Actions workflow; env vars become Actions variables | – |
| **AWS S3 + CloudFront** | Everything in one AWS account, can also be in Terraform | More setup; CloudFront free allowance depends on your account's plan | Not included yet |

**Suggestion:** Vercel while this is a personal project; Cloudflare Pages if it becomes commercial and you want to stay free.

## What this costs

| Item | Free allowance | This app |
| --- | --- | --- |
| Lambda | 1M requests + 400,000 GB-seconds a month, always free | Each report ≈ 100–200 requests (polling) + 2 background runs |
| Function URL | No charge beyond Lambda | – |
| S3 | A few small files per report, deleted after 30 days | Cents at most |
| CloudWatch Logs | 5 GB/month | Kept 14 days |
| Qdrant Cloud | Free cluster (1 GB RAM, 4 GB disk) | ~300 pages fits easily |
| Gemini | Free tier with daily limits | See the warning below |

The budget alert (set `budget_alert_email`) emails you if a month goes above $1.

## Before real users (not blockers for a demo)

- **No login:** anyone with a report link/id can read that report. Needs auth before real patients use it.
- **Gemini free tier:** Google may use what you send to improve its products. Use the paid tier for real reports (README already says so).
- **T-001 matters more now:** with Gemini embeddings, test names (including sensitive ones like HIV) are sent to the embedding API. Fix it first.
- **Rate limit is per Lambda instance** and set to 1000/15 min to survive polling (T-007 is the real fix).
- **Library refresh:** the `kb-refresh` Lambda → SQS → ingest worker pipeline is not deployed; to update the library, rerun step 1 with `--refresh`.

## Day-to-day

```bash
bash infra/deploy-backend.sh                              # redeploy after backend changes
aws logs tail /aws/lambda/medical-report-explainer-prod-api --follow --region ap-south-1
cd infra/terraform && terraform destroy                 # remove everything (empty the reports bucket first)
```

Frontend redeploys itself on every push to the connected branch.

`terraform.tfstate` and `terraform.tfvars` hold your keys in plain text and are git-ignored. Don't commit them.
