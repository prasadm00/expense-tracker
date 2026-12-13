import { Router } from 'express';
import { z } from 'zod';
import { OVERALL_BUDGET } from '../constants.js';
import { Budget } from '../models/Budget.js';
import { HttpError, asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { budgetStatus } from '../utils/budget.js';
import { currentMonth } from '../utils/dates.js';
import { categoryLists } from '../utils/categories.js';
import { monthStr, moneySchema, oidParam } from '../utils/validators.js';
const router = Router();
const monthQuery = z.object({ month: monthStr.default(currentMonth) });
router.get('/', validate(monthQuery, 'query'), asyncHandler(async (req, res) => {
  res.json({ items: await budgetStatus(req.user._id, req.query.month) });
}));
// Sets the budget from `month` onwards. Earlier months keep the limit they had.
router.put('/', validate(z.object({
  category: z.string().trim().min(1).max(50),
  limit: moneySchema(),
  month: monthStr.default(currentMonth),
  carryOver: z.boolean().optional().default(false),
}).strict()), asyncHandler(async (req, res) => {
  const { category, limit, month, carryOver } = req.body;
  if (category !== OVERALL_BUDGET && !(await categoryLists(req.user._id)).expense.includes(category)) throw new HttpError(400, 'Unknown expense category');
  await Budget.findOneAndUpdate(
    { user: req.user._id, category, month },
    { limit, carryOver, removed: false },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );
  res.json({ items: await budgetStatus(req.user._id, month) });
}));
// Stops a budget from `month` onwards without touching earlier months.
router.delete('/:id', validate(monthQuery, 'query'), asyncHandler(async (req, res) => {
  const b = await Budget.findOne({ _id: oidParam(req.params.id), user: req.user._id });
  if (!b) throw new HttpError(404, 'Not found');
  const { month } = req.query;
  if (b.month === month || b.month > month) {
    const earlier = await Budget.exists({ user: req.user._id, category: b.category, month: { $lt: b.month } });
    if (earlier) { b.removed = true; b.month = month; await b.save(); } else await b.deleteOne();
  } else {
    await Budget.create({ user: req.user._id, category: b.category, month, limit: 0, removed: true });
  }
  res.json({ ok: true });
}));
export default router;
