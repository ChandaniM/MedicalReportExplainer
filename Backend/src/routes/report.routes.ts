import { Router } from 'express';
import { API_PATHS } from '../constants/index.js';
import { getReport, uploadReport } from '../controllers/report.controller.js';
import { uploadReportFile } from '../middleware/upload.js';

/** Report routes: map URL + middleware to controllers only. */
export const reportRouter = Router();

// Express 5 forwards rejected async handlers to the error middleware, so no wrapper is needed.
reportRouter.post(API_PATHS.UPLOAD, uploadReportFile, uploadReport);
reportRouter.get(API_PATHS.REPORT_BY_ID, getReport);
