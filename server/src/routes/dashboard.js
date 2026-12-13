import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { monthSummary } from '../utils/summary.js';
import { currentMonth } from '../utils/dates.js';
import { safeRunRecurring } from '../utils/recurring.js';

const router = Router();

router.get('/', validate(z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).default(currentMonth) }), 'query'),
  asyncHandler(async (req, res) => {
    await safeRunRecurring(req.user._id);
    res.json(await monthSummary(req.user._id, req.query.month));
  }));

export default router;
