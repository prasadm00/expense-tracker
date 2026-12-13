import { Router } from 'express';
import { z } from 'zod';
import { PAYMENT_METHODS, FREQUENCIES } from '../constants.js';
import { Recurring } from '../models/Recurring.js';
import { HttpError, asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { moneySchema, dateField, optionalDate, oidParam } from '../utils/validators.js';
import { assertCategory } from '../utils/categories.js';
import { runRecurring, nextDate } from '../utils/recurring.js';
import { isoDay } from '../utils/dates.js';
const router = Router();
const body = z.object({
  type: z.enum(['income', 'expense']),
  amount: moneySchema(),
  category: z.string().trim().min(1).max(50),
  paymentMethod: z.enum(PAYMENT_METHODS).optional().default('upi'),
  note: z.string().trim().max(200).optional().default(''),
  frequency: z.enum(FREQUENCIES),
  startDate: dateField(2000),
  endDate: optionalDate,
  active: z.boolean().optional().default(true),
}).strict().refine((v) => !v.endDate || v.endDate >= v.startDate, { path: ['endDate'], message: 'End date must be after the start date' });
const ser = (r) => ({
  id: r._id, type: r.type, amount: r.amount, category: r.category, paymentMethod: r.paymentMethod, note: r.note,
  frequency: r.frequency, startDate: isoDay(r.startDate), endDate: r.endDate ? isoDay(r.endDate) : null,
  active: r.active, nextDate: isoDay(nextDate(r)),
});
router.get('/', asyncHandler(async (req, res) => {
  const items = await Recurring.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  res.json({ items: items.map(ser) });
}));
router.post('/', validate(body), asyncHandler(async (req, res) => {
  await assertCategory(req.user._id, req.body.type, req.body.category);
  const r = await Recurring.create({ ...req.body, user: req.user._id });
  await runRecurring(req.user._id); // creates any occurrences already due (e.g. a start date in the past)
  res.status(201).json({ item: ser(await Recurring.findById(r._id)) });
}));
router.put('/:id', validate(body), asyncHandler(async (req, res) => {
  await assertCategory(req.user._id, req.body.type, req.body.category);
  const r = await Recurring.findOne({ _id: oidParam(req.params.id), user: req.user._id });
  if (!r) throw new HttpError(404, 'Not found');
  // Changing the schedule restarts counting from "now" so already created transactions are never duplicated.
  const scheduleChanged = r.frequency !== req.body.frequency || isoDay(r.startDate) !== isoDay(req.body.startDate);
  Object.assign(r, req.body);
  if (scheduleChanged) {
    let k = 0;
    const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    while (nextDate({ ...r.toObject(), generated: k }) <= today && k < 5000) k++;
    r.generated = k;
  }
  await r.save();
  await runRecurring(req.user._id);
  res.json({ item: ser(await Recurring.findById(r._id)) });
}));
router.delete('/:id', asyncHandler(async (req, res) => {
  const r = await Recurring.findOneAndDelete({ _id: oidParam(req.params.id), user: req.user._id });
  if (!r) throw new HttpError(404, 'Not found');
  res.json({ ok: true }); // transactions already created stay as normal records
}));
export default router;
