import { Router } from 'express';
import { z } from 'zod';
import { ASSET_CATEGORIES, LIABILITY_CATEGORIES } from '../constants.js';
import { NetWorthItem } from '../models/NetWorthItem.js';
import { HttpError, asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { moneySchema, oidParam } from '../utils/validators.js';
import { netWorthSummary } from '../utils/networth.js';
const router = Router();
const body = z.object({
  kind: z.enum(['asset', 'liability']),
  category: z.string(),
  name: z.string().trim().min(1).max(80),
  value: moneySchema(1e13, { allowZero: true }),
  notes: z.string().trim().max(300).optional().default(''),
}).strict().refine((v) => (v.kind === 'asset' ? ASSET_CATEGORIES : LIABILITY_CATEGORIES).includes(v.category), { path: ['category'], message: 'Invalid category for this kind' });
const ser = (i) => ({ id: i._id, kind: i.kind, category: i.category, name: i.name, value: i.value, notes: i.notes, updatedAt: i.updatedAt.toISOString().slice(0, 10) });
router.get('/', asyncHandler(async (req, res) => {
  const [summary, items] = await Promise.all([netWorthSummary(req.user._id), NetWorthItem.find({ user: req.user._id }).sort({ kind: 1, name: 1 }).lean()]);
  res.json({ ...summary, items: items.map(ser), categories: { asset: ASSET_CATEGORIES, liability: LIABILITY_CATEGORIES } });
}));
router.post('/items', validate(body), asyncHandler(async (req, res) => {
  res.status(201).json({ item: ser(await NetWorthItem.create({ ...req.body, user: req.user._id })) });
}));
router.put('/items/:id', validate(body), asyncHandler(async (req, res) => {
  const i = await NetWorthItem.findOneAndUpdate({ _id: oidParam(req.params.id), user: req.user._id }, req.body, { returnDocument: 'after', runValidators: true });
  if (!i) throw new HttpError(404, 'Not found');
  res.json({ item: ser(i) });
}));
router.delete('/items/:id', asyncHandler(async (req, res) => {
  const i = await NetWorthItem.findOneAndDelete({ _id: oidParam(req.params.id), user: req.user._id });
  if (!i) throw new HttpError(404, 'Not found');
  res.json({ ok: true });
}));
export default router;
