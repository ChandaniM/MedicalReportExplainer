# Medical Report Explainer: Frontend

Next.js app for uploading a lab report, correcting the extracted values, and reading plain-language results with sources.

## Run

```bash
cp .env.example .env.local
npm install
npm run dev        # http://localhost:3000
npm test
npm run lint
npm run typecheck
```

Demo mode (`NEXT_PUBLIC_USE_MOCK_API=true`) serves sample data from `src/services/mockReportApi.ts` and shows a warning banner on every page. Set it to `false` and set `NEXT_PUBLIC_API_BASE_URL` to use the real backend.

## Rules this code relies on

- The backend assigns every status. The frontend only displays it.
- An explanation with no citation is replaced by the "not enough information" message (`isGrounded`).
- Report data stays in memory (`ReportSessionContext`) and is never written to browser storage.
- Next.js keeps pages mounted but hidden, so anything holding report data needs `key={reportId}`.

## API contract for the backend

Base path `/api/v1`. Success is `{ "success": true, "data": ... }` and failure is `{ "success": false, "error": { "code", "message" } }`. `error.message` is shown to the user. Types are in `src/types/report.ts`.

| Method and path | Request | `data` |
|---|---|---|
| `POST /reports` | multipart: `file`, `consent=true` | `ExtractedReport` |
| `POST /reports/{id}/analysis` | `{ tests: ExtractedTest[] }` | `AnalysisResult` |
| `POST /reports/{id}/chat` | `{ message, history: ChatTurn[] }` | `ChatReply` |
| `DELETE /reports/{id}` | none | 204, no body |

The consent text in the UI promises that a report is deleted on request or when the session ends. The backend must enforce this, including for users who close the tab without deleting.
