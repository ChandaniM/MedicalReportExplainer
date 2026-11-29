# kb-refresh Lambda

Collects the pages for the RAG knowledge library:

1. Fetches all MedlinePlus lab-test pages (public domain), politely, one per second.
2. Cleans each page into JSON, using the same parser as the backend.
3. Saves **new or changed** pages to S3: `knowledge/medlineplus/<testId>.json`, the same format as the backend's `knowledge/medlineplus/` files.

It embeds nothing and needs **no AI key** (no Gemini, no Bedrock). The backend's ingest worker reads the saved pages and embeds them with its own model (local Ollama).

Each saved file carries its content hash in S3 metadata (`x-amz-meta-dochash`). A page whose content didn't change is not written again, so S3 only announces real changes. If the 15-minute Lambda limit gets close, the function starts a fresh run of itself, which continues where the last one stopped.

```
MedlinePlus ──> kb-refresh (fetch + clean) ──> S3 medical-knowledge-278777648900/knowledge/medlineplus/*.json
                                                   │ S3 "new file" message
                                                   ▼
                                               SQS kb-ingest ──(after 5 failed tries)──> SQS kb-ingest-failed
                                                   ▲ worker pulls (no webhook, nothing calls the backend)
                                                   │
                                  backend ingest worker ──> Ollama ──> Qdrant
```

## The queue (set up)

| Item | Setting |
|---|---|
| Queue | `kb-ingest` (ap-southeast-2), encrypted (SQS-managed) |
| Who can send | Only S3 for the bucket `medical-knowledge-278777648900` in this account (queue policy) |
| What sends | Every new or replaced `knowledge/medlineplus/*.json` file (`s3:ObjectCreated:*`) |
| Kept for | 14 days, so nothing is lost while the backend is off |
| Visibility timeout | 5 minutes: a message being worked on is hidden for that long, then comes back if not deleted |
| Long polling | 20 seconds, so an idle worker makes few requests |
| Failed messages | After 5 failed tries a message moves to `kb-ingest-failed` (kept 14 days) |

## The backend worker

The backend's ingest worker (`Backend/src/services/rag/ingestWorker.ts`) starts with the API when `KB_INGEST_QUEUE_URL` is set in `Backend/.env`, and only when `EMBEDDING_PROVIDER=ollama`. For each message it:
1. reads the page from S3,
2. splits, embeds (Ollama) and stores it in Qdrant, skipping it if unchanged,
3. deletes the message.

If Ollama or Qdrant fails, the message stays in the queue and is tried again (after 5 tries it moves to `kb-ingest-failed`). The worker's AWS identity needs only:
- `sqs:ReceiveMessage` and `sqs:DeleteMessage` on `kb-ingest`
- `s3:GetObject` on `medical-knowledge-278777648900/knowledge/medlineplus/*`

To move failed messages back after fixing the problem: SQS console, then `kb-ingest-failed`, then **Start DLQ redrive**.

Each message body is the standard S3 event: `Records[].s3.bucket.name` and `Records[].s3.object.key` (URL-encoded). When the notification is first set up, S3 also sends an `s3:TestEvent` message with no `Records`; the worker must delete and ignore it.

## 1. Build the upload file (on this computer, in this folder)

```bash
npm install          # first time only (project-local packages)
npm test             # 17 tests
npm run package      # creates kb-refresh.zip
```

Upload **`lambda/kb-refresh/kb-refresh.zip`**, not `lambda/kb-refresh.zip` (an old, wrong 42 MB file).

## 2. Set up the Lambda (region ap-southeast-2)

1. **Code:** upload `kb-refresh.zip`. Runtime **Node.js 22.x**, handler **`index.handler`**.
2. **General configuration:** memory **512 MB**, timeout **15 min 0 sec**.
3. **Environment variables:**

   | Key | Value |
   |---|---|
   | `KNOWLEDGE_BUCKET` | `medical-knowledge-278777648900` (its own private bucket, kept apart from users' reports) |
   | `KNOWLEDGE_PREFIX` | optional, default `knowledge/medlineplus/` |
   | `MAX_CONTINUATIONS` | optional, default `5` |

   The old `GEMINI_API_KEY`, `QDRANT_URL`, `QDRANT_API_KEY`, `QDRANT_COLLECTION` and `EMBEDDING_DIMENSIONS` are no longer used. Remove them.
4. **Permissions:** the role needs [`iam-policy.json`](iam-policy.json), with `REGION`, `ACCOUNT_ID` and `BUCKET` replaced: invoke itself, and read and write only `knowledge/medlineplus/` in the bucket.
5. **Asynchronous invocation:** retry attempts **0**.

## 3. Run it

- `{"limit": 3}`: 3 pages, about 10 seconds.
- `{}`: all 303 pages, about 6–10 minutes. Later runs only write changed pages.
- `{"refresh": true}`: writes every page again.

The result looks like `{"status":"done","pagesFound":303,"saved":303,"unchanged":0,"failed":[]}`. Logs are in CloudWatch: `aws logs tail /aws/lambda/kb-refresh --region ap-southeast-2 --since 30m --format short`.

## 4. Automatic runs

The EventBridge Scheduler schedule `kb-refresh-daily` (role `kb-refresh-scheduler`, retries 0) runs it at 08:30 UTC. It is **disabled** while the move to Ollama is in progress. When it's turned back on, **weekly** is enough, because MedlinePlus pages change rarely:

```bash
aws scheduler update-schedule --region ap-southeast-2 --name kb-refresh-daily --state ENABLED --schedule-expression "cron(30 8 ? * MON *)" --schedule-expression-timezone UTC --flexible-time-window Mode=OFF --target '{"Arn":"arn:aws:lambda:ap-southeast-2:278777648900:function:kb-refresh","RoleArn":"arn:aws:iam::278777648900:role/kb-refresh-scheduler","Input":"{}","RetryPolicy":{"MaximumRetryAttempts":0}}'
```

## Cost

| Item | Cost |
|---|---|
| Lambda | Within the free tier |
| S3 | About 303 small files: a few cents at most |
| AI / embeddings | None in the Lambda |
