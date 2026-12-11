import { Router } from 'express';
import { API_PATHS } from '../constants/index.js';
import { currentUser, loginUser, logoutUser, signupUser } from '../controllers/auth.controller.js';
import { authRateLimit, requireAuth } from '../middleware/auth.js';

/** Login routes: map URL + middleware to controllers only. */
export const authRouter = Router();

authRouter.post(API_PATHS.SIGNUP, authRateLimit, signupUser);
authRouter.post(API_PATHS.LOGIN, authRateLimit, loginUser);
authRouter.post(API_PATHS.LOGOUT, logoutUser);
authRouter.get(API_PATHS.ME, requireAuth, currentUser);
