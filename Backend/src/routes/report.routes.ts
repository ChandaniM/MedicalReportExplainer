import { Router } from 'express';
import { API_PATHS } from '../constants/index.js';
import { createQuestion, listQuestions } from '../controllers/chat.controller.js';
import { explainReport, getExplanation } from '../controllers/explanation.controller.js';
import { getReport, updateReport, uploadReport } from '../controllers/report.controller.js';
import { uploadReportFile } from '../middleware/upload.js';

/** Report routes: map URL + middleware to controllers only. */
export const reportRouter = Router();

// Express 5 forwards rejected async handlers to the error middleware, so no wrapper is needed.
reportRouter.post(API_PATHS.UPLOAD, uploadReportFile, uploadReport);
reportRouter.get(API_PATHS.REPORT_BY_ID, getReport);
reportRouter.put(API_PATHS.REPORT_BY_ID, updateReport);
reportRouter.post(API_PATHS.EXPLAIN, explainReport);
reportRouter.get(API_PATHS.EXPLANATION, getExplanation);
reportRouter.get(API_PATHS.QUESTIONS, listQuestions);
reportRouter.post(API_PATHS.QUESTIONS, createQuestion);
