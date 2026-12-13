import { Router } from 'express';
import { z } from 'zod';
import { Transaction } from '../models/Transaction.js';
import { asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { oid } from '../utils/validators.js';
import { toPaise, fromPaise } from '../utils/money.js';
const router = Router();
// Yearly report: month-by-month totals and category totals. Past months are read from stored transactions only.
router.get('/', validate(z.object({ year: z.coerce.number().int().min(2000).max(2099).default(() => new Date().getUTCFullYear()) }), 'query'), asyncHandler(async (req, res) => {
  const { year } = req.query;
  const uid = oid(req.user._id);
  const range = { $gte: new Date(Date.UTC(year, 0, 1)), $lt: new Date(Date.UTC(year + 1, 0, 1)) };
  const [byMonth, byCat] = await Promise.all([
    Transaction.aggregate([{ $match: { user: uid, date: range } }, { $group: { _id: { m: { $month: '$date' }, type: '$type' }, total: { $sum: '$amount' } } }]),
    Transaction.aggregate([{ $match: { user: uid, date: range } }, { $group: { _id: { type: '$type', category: '$category' }, total: { $sum: '$amount' }, count: { $sum: 1 } } }]),
  ]);
  const months = Array.from({ length: 12 }, (_, i) => {
    const get = (t) => toPaise(byMonth.find((r) => r._id.m === i + 1 && r._id.type === t)?.total || 0);
    return { month: `${year}-${String(i + 1).padStart(2, '0')}`, income: get('income'), expense: get('expense') };
  });
  const out = months.map((m) => ({ ...m, savings: fromPaise(m.income - m.expense), income: fromPaise(m.income), expense: fromPaise(m.expense) }));
  const income = months.reduce((a, m) => a + m.income, 0);
  const expense = months.reduce((a, m) => a + m.expense, 0);
  const cats = (type) => byCat.filter((r) => r._id.type === type).map((r) => ({ category: r._id.category, total: fromPaise(toPaise(r.total)), count: r.count })).sort((a, b) => b.total - a.total);
  res.json({
    year, months: out,
    totals: { income: fromPaise(income), expense: fromPaise(expense), savings: fromPaise(income - expense), savingsRate: income > 0 ? Math.round(((income - expense) / income) * 100) : 0 },
    expenseByCategory: cats('expense'), incomeByCategory: cats('income'),
  });
}));
export default router;
