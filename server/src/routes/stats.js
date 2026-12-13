import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { monthStr } from '../utils/validators.js';
import { currentMonth } from '../utils/dates.js';
import { safeRunRecurring } from '../utils/recurring.js';
import { statistics } from '../utils/stats.js';
const router = Router();
router.get('/', validate(z.object({
  month: monthStr.default(currentMonth),
  months: z.coerce.number().int().refine((n) => [3, 6, 12, 24].includes(n), 'months must be 3, 6, 12 or 24').default(6),
}), 'query'), asyncHandler(async (req, res) => {
  await safeRunRecurring(req.user._id);
  res.json(await statistics(req.user._id, req.query.month, req.query.months));
}));
export default router;
