import { Router } from 'express';
import { z } from 'zod';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../constants.js';
import { Category } from '../models/Category.js';
import { Transaction } from '../models/Transaction.js';
import { Recurring } from '../models/Recurring.js';
import { Budget } from '../models/Budget.js';
import { HttpError, asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { categoryLists } from '../utils/categories.js';
import { oidParam } from '../utils/validators.js';
const router = Router();
const name = z.string().trim().min(1).max(40).refine((s) => !/[|*]/.test(s), 'Name cannot contain | or *');
const BUILT_IN = { expense: EXPENSE_CATEGORIES, income: INCOME_CATEGORIES };
const ser = (c) => ({ id: c._id, type: c.type, name: c.name });
async function usage(userId, type, categoryName) {
  const [tx, rec, bud] = await Promise.all([
    Transaction.countDocuments({ user: userId, type, category: categoryName }),
    Recurring.countDocuments({ user: userId, type, category: categoryName }),
    type === 'expense' ? Budget.countDocuments({ user: userId, category: categoryName }) : 0,
  ]);
  return { transactions: tx, recurring: rec, budgets: bud };
}
async function assertFree(userId, type, newName, exceptId) {
  const clash = BUILT_IN[type].some((n) => n.toLowerCase() === newName.toLowerCase())
    || (await Category.exists({ user: userId, type, name: new RegExp(`^${newName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), _id: { $ne: exceptId } }));
  if (clash) throw new HttpError(409, 'A category with that name already exists');
}
router.get('/', asyncHandler(async (req, res) => res.json(await categoryLists(req.user._id))));
router.post('/', validate(z.object({ type: z.enum(['income', 'expense']), name }).strict()), asyncHandler(async (req, res) => {
  if ((await Category.countDocuments({ user: req.user._id })) >= 100) throw new HttpError(400, 'You can have at most 100 custom categories');
  await assertFree(req.user._id, req.body.type, req.body.name);
  const c = await Category.create({ ...req.body, user: req.user._id });
  res.status(201).json({ item: ser(c) });
}));
// Renaming rewrites the category on existing records so history stays consistent.
router.put('/:id', validate(z.object({ name }).strict()), asyncHandler(async (req, res) => {
  const c = await Category.findOne({ _id: oidParam(req.params.id), user: req.user._id });
  if (!c) throw new HttpError(404, 'Not found');
  await assertFree(req.user._id, c.type, req.body.name, c._id);
  const old = c.name;
  c.name = req.body.name;
  await c.save();
  const f = { user: req.user._id, type: c.type, category: old };
  await Promise.all([
    Transaction.updateMany(f, { category: c.name }), Recurring.updateMany(f, { category: c.name }),
    c.type === 'expense' ? Budget.updateMany({ user: req.user._id, category: old }, { category: c.name }) : null,
  ]);
  res.json({ item: ser(c) });
}));
// Deleting a category that is in use needs a replacement category so no record loses its category.
router.delete('/:id', validate(z.object({ reassignTo: z.string().trim().max(40).optional() }), 'query'), asyncHandler(async (req, res) => {
  const c = await Category.findOne({ _id: oidParam(req.params.id), user: req.user._id });
  if (!c) throw new HttpError(404, 'Not found');
  const used = await usage(req.user._id, c.type, c.name);
  if (used.transactions || used.recurring) {
    const { reassignTo } = req.query;
    if (!reassignTo) throw new HttpError(409, `This category is used by ${used.transactions} transaction(s) and ${used.recurring} recurring rule(s). Choose a category to move them to.`);
    const lists = await categoryLists(req.user._id);
    if (reassignTo === c.name || !lists[c.type].includes(reassignTo)) throw new HttpError(400, 'Invalid replacement category');
    const f = { user: req.user._id, type: c.type, category: c.name };
    await Promise.all([Transaction.updateMany(f, { category: reassignTo }), Recurring.updateMany(f, { category: reassignTo })]);
  }
  if (c.type === 'expense') await Budget.deleteMany({ user: req.user._id, category: c.name });
  await c.deleteOne();
  res.json({ ok: true });
}));
export default router;
