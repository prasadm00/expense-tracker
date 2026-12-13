import express, { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { PAYMENT_METHODS } from '../constants.js';
import { Transaction } from '../models/Transaction.js';
import { HttpError, asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { monthRange, escapeRegex } from '../utils/dates.js';
import { serializeTx } from '../utils/summary.js';
import { categoryLists, assertCategory } from '../utils/categories.js';
import { safeRunRecurring } from '../utils/recurring.js';
import { csvCell, parseCsv, parseDay, unneutralise } from '../utils/csv.js';
import { moneySchema, dateField, monthStr, dayStr, oidParam } from '../utils/validators.js';
import { toPaise, fromPaise } from '../utils/money.js';
const router = Router();
const bodySchema = z.object({
  type: z.enum(['income', 'expense']),
  amount: moneySchema(),
  category: z.string().trim().min(1).max(50),
  date: dateField(2000),
  note: z.string().trim().max(200).optional().default(''),
  paymentMethod: z.enum(PAYMENT_METHODS).optional().default('upi'),
}).strict();
const querySchema = z.object({
  month: monthStr.optional(),
  from: dayStr.optional(),
  to: dayStr.optional(),
  type: z.enum(['income', 'expense']).optional(),
  category: z.string().max(50).optional(),
  q: z.string().max(100).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
function buildFilter(userId, q) {
  const f = { user: new mongoose.Types.ObjectId(String(userId)) };
  if (q.month) { const { start, end } = monthRange(q.month); f.date = { $gte: start, $lt: end }; }
  else if (q.from || q.to) {
    f.date = {};
    if (q.from) f.date.$gte = new Date(`${q.from}T00:00:00Z`);
    if (q.to) f.date.$lt = new Date(new Date(`${q.to}T00:00:00Z`).getTime() + 86400000);
  }
  if (q.type) f.type = q.type;
  if (q.category) f.category = q.category;
  if (q.q) { const re = new RegExp(escapeRegex(q.q), 'i'); f.$or = [{ note: re }, { category: re }]; }
  return f;
}
router.get('/', validate(querySchema, 'query'), asyncHandler(async (req, res) => {
  await safeRunRecurring(req.user._id);
  const q = req.query;
  const filter = buildFilter(req.user._id, q);
  const [items, total, sums] = await Promise.all([
    Transaction.find(filter).sort({ date: -1, createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
    Transaction.countDocuments(filter),
    Transaction.aggregate([{ $match: filter }, { $group: { _id: '$type', total: { $sum: '$amount' } } }]),
  ]);
  const sum = (t) => fromPaise(toPaise(sums.find((s) => s._id === t)?.total || 0));
  res.json({ items: items.map(serializeTx), total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)), totals: { income: sum('income'), expense: sum('expense') } });
}));
router.get('/export', validate(querySchema.omit({ page: true, limit: true }), 'query'), asyncHandler(async (req, res) => {
  const items = await Transaction.find(buildFilter(req.user._id, req.query)).sort({ date: -1 }).limit(50000).lean();
  const rows = [['Date', 'Type', 'Category', 'Amount', 'Payment Method', 'Note'].map(csvCell).join(',')];
  for (const t of items) rows.push([t.date.toISOString().slice(0, 10), t.type, t.category, t.amount, t.paymentMethod, t.note].map(csvCell).join(','));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="transactions.csv"');
  res.send(rows.join('\n'));
}));
// ---- CSV import: preview first, nothing is saved until /import/commit ----
const MAX_IMPORT_ROWS = 2000;
const importBody = z.object({ csv: z.string().min(1).max(1_000_000), skipDuplicates: z.boolean().optional().default(true) }).strict();
const bigJson = express.json({ limit: '1mb' });
const HEADERS = { date: 'date', type: 'type', category: 'category', amount: 'amount', 'payment method': 'paymentMethod', paymentmethod: 'paymentMethod', note: 'note', description: 'note' };
const dupKey = (r) => `${r.date}|${r.type}|${r.category}|${toPaise(r.amount)}|${r.note}`;
async function analyseCsv(userId, csv) {
  const table = parseCsv(csv);
  if (table.length < 2) throw new HttpError(400, 'The file needs a header row and at least one data row');
  if (table.length - 1 > MAX_IMPORT_ROWS) throw new HttpError(400, `Too many rows. The limit is ${MAX_IMPORT_ROWS} per import`);
  const cols = table[0].map((h) => HEADERS[h.trim().toLowerCase()]);
  for (const need of ['date', 'type', 'category', 'amount']) {
    if (!cols.includes(need)) throw new HttpError(400, `Missing required column "${need}". Expected: Date, Type, Category, Amount, Payment Method, Note`);
  }
  const lists = await categoryLists(userId);
  const rows = table.slice(1).map((cells, idx) => {
    const raw = {};
    cols.forEach((c, i) => { if (c) raw[c] = unneutralise((cells[i] ?? '').trim()); });
    const errors = [];
    const date = parseDay(raw.date || '');
    if (!date) errors.push('Invalid date (use YYYY-MM-DD or DD/MM/YYYY)');
    const type = (raw.type || '').toLowerCase();
    if (!['income', 'expense'].includes(type)) errors.push('Type must be income or expense');
    const amount = Number((raw.amount || '').replace(/,/g, ''));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12) errors.push('Amount must be a positive number');
    else if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) errors.push('Amount can have at most 2 decimals');
    const category = raw.category || '';
    if (['income', 'expense'].includes(type) && !lists[type].includes(category)) errors.push(`Unknown ${type} category "${category}"`);
    const paymentMethod = (raw.paymentMethod || 'upi').toLowerCase().replace(/ /g, '_');
    if (!PAYMENT_METHODS.includes(paymentMethod)) errors.push(`Unknown payment method "${raw.paymentMethod}"`);
    const note = (raw.note || '').slice(0, 200);
    return { line: idx + 2, errors, data: errors.length ? null : { date, type, category, amount: fromPaise(toPaise(amount)), paymentMethod, note } };
  });
  const valid = rows.filter((r) => r.data);
  if (valid.length) {
    const dates = valid.map((r) => r.data.date).sort();
    const existing = await Transaction.find({
      user: userId, date: { $gte: new Date(`${dates[0]}T00:00:00Z`), $lte: new Date(`${dates[dates.length - 1]}T00:00:00Z`) },
    }).lean();
    const seen = new Set(existing.map((t) => dupKey({ ...t, date: t.date.toISOString().slice(0, 10) })));
    for (const r of valid) r.duplicate = seen.has(dupKey(r.data));
  }
  return rows;
}
const slim = (rows) => rows.map((r) => ({ line: r.line, errors: r.errors, duplicate: !!r.duplicate, ...(r.data || {}) }));
router.post('/import/preview', bigJson, validate(importBody), asyncHandler(async (req, res) => {
  const rows = await analyseCsv(req.user._id, req.body.csv);
  res.json({
    rows: slim(rows).slice(0, 200),
    summary: { total: rows.length, valid: rows.filter((r) => r.data).length, invalid: rows.filter((r) => !r.data).length, duplicates: rows.filter((r) => r.duplicate).length },
  });
}));
router.post('/import/commit', bigJson, validate(importBody), asyncHandler(async (req, res) => {
  const rows = await analyseCsv(req.user._id, req.body.csv);
  const toSave = rows.filter((r) => r.data && !(req.body.skipDuplicates && r.duplicate));
  if (toSave.length) {
    await Transaction.insertMany(toSave.map((r) => ({ ...r.data, date: new Date(`${r.data.date}T00:00:00Z`), user: req.user._id })));
  }
  res.status(201).json({ imported: toSave.length, skippedInvalid: rows.filter((r) => !r.data).length, skippedDuplicates: rows.filter((r) => r.data && req.body.skipDuplicates && r.duplicate).length });
}));
router.post('/', validate(bodySchema), asyncHandler(async (req, res) => {
  await assertCategory(req.user._id, req.body.type, req.body.category);
  const t = await Transaction.create({ ...req.body, user: req.user._id });
  res.status(201).json({ item: serializeTx(t) });
}));
router.put('/:id', validate(bodySchema), asyncHandler(async (req, res) => {
  await assertCategory(req.user._id, req.body.type, req.body.category);
  const t = await Transaction.findOneAndUpdate({ _id: oidParam(req.params.id), user: req.user._id }, req.body, { returnDocument: 'after', runValidators: true });
  if (!t) throw new HttpError(404, 'Not found');
  res.json({ item: serializeTx(t) });
}));
router.delete('/:id', asyncHandler(async (req, res) => {
  const t = await Transaction.findOneAndDelete({ _id: oidParam(req.params.id), user: req.user._id });
  if (!t) throw new HttpError(404, 'Not found');
  res.json({ ok: true });
}));
export default router;
