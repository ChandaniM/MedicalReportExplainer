import { Router } from 'express';
import { API_PATHS } from '../constants/index.js';
import { createQuestion, listQuestions } from '../controllers/chat.controller.js';
import { explainReport, getExplanation } from '../controllers/explanation.controller.js';
import { getReport, updateReport, uploadReport } from '../controllers/report.controller.js';
import { requireAuth, requireReportOwner } from '../middleware/auth.js';
import { uploadReportFile } from '../middleware/upload.js';

/** Report routes: map URL + middleware to controllers only. Every route needs a login. */
export const reportRouter = Router();

// Express 5 forwards rejected async handlers to the error middleware, so no wrapper is needed.
reportRouter.use(requireAuth);
reportRouter.post(API_PATHS.UPLOAD, uploadReportFile, uploadReport);
// Only the user who uploaded a report may read, edit, explain or ask about it.
reportRouter.get(API_PATHS.REPORT_BY_ID, requireReportOwner, getReport);
reportRouter.put(API_PATHS.REPORT_BY_ID, requireReportOwner, updateReport);
reportRouter.post(API_PATHS.EXPLAIN, requireReportOwner, explainReport);
reportRouter.get(API_PATHS.EXPLANATION, requireReportOwner, getExplanation);
reportRouter.get(API_PATHS.QUESTIONS, requireReportOwner, listQuestions);
reportRouter.post(API_PATHS.QUESTIONS, requireReportOwner, createQuestion);
