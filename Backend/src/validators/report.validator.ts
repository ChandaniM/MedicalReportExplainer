import { z } from 'zod';

/** Route params for GET /reports/:id. The id must be a UUID, so it can never form a path like "../x". */
export const reportIdParamsSchema = z.object({ id: z.uuid() });
