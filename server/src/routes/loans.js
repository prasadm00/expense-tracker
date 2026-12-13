import { Router } from 'express';
import { z } from 'zod';
import { Loan } from '../models/Loan.js';
import { HttpError, asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { moneySchema, dateField, optionalDate, oidParam } from '../utils/validators.js';
import { computeLoan, interestFromRate, loanTotals } from '../utils/loans.js';
import { todayStr, isoDay } from '../utils/dates.js';
import { toPaise, fromPaise } from '../utils/money.js';
const router = Router();
const body = z.object({
  person: z.string().trim().min(1).max(80),
  contact: z.string().trim().max(120).optional().default(''),
  principal: moneySchema(),
  dateLent: dateField(),
  reason: z.string().trim().max(200).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
  expectedDate: optionalDate,
  interestRate: z.union([z.literal('').transform(() => undefined), z.null().transform(() => undefined), z.coerce.number().min(0).max(1000)]).optional(),
  interestAmount: z.union([z.literal('').transform(() => undefined), z.null().transform(() => undefined), moneySchema(1e12, { allowZero: true })]).optional(),
}).strict().refine((v) => !v.expectedDate || v.expectedDate >= v.dateLent, { path: ['expectedDate'], message: 'Expected date must be on or after the date lent' });
const repaymentBody = z.object({ amount: moneySchema(), date: dateField(), note: z.string().trim().max(200).optional().default('') }).strict();
function fields(b) {
  // An explicit amount wins. Otherwise a rate gives simple interest up to the expected repayment date.
  const interestAmount = b.interestAmount ?? interestFromRate(b.principal, b.interestRate, b.dateLent, b.expectedDate);
  return { ...b, interestAmount, interestRate: b.interestRate ?? undefined };
}
const find = (req) => Loan.findOne({ _id: oidParam(req.params.id), user: req.user._id });
router.get('/', validate(z.object({ status: z.enum(['active', 'partially_repaid', 'repaid', 'overdue']).optional(), archived: z.enum(['true', 'false']).default('false') }), 'query'),
  asyncHandler(async (req, res) => {
    const all = (await Loan.find({ user: req.user._id }).sort({ dateLent: -1 }).lean()).map((l) => computeLoan(l));
    const items = all.filter((l) => l.archived === (req.query.archived === 'true') && (!req.query.status || l.status === req.query.status));
    res.json({ items, totals: loanTotals(all) });
  }));
router.post('/', validate(body), asyncHandler(async (req, res) => {
  const l = await Loan.create({ ...fields(req.body), user: req.user._id });
  res.status(201).json({ item: computeLoan(l.toObject()) });
}));
router.put('/:id', validate(body), asyncHandler(async (req, res) => {
  const l = await find(req);
  if (!l) throw new HttpError(404, 'Not found');
  l.set({ ...fields(req.body), interestRate: req.body.interestRate ?? undefined });
  const c = computeLoan(l.toObject());
  if (toPaise(l.principal) + toPaise(l.interestAmount) < toPaise(c.repaid)) throw new HttpError(400, 'Amount due cannot be lower than what has already been repaid');
  await l.save();
  res.json({ item: computeLoan(l.toObject()) });
}));
router.delete('/:id', asyncHandler(async (req, res) => {
  const l = await Loan.findOneAndDelete({ _id: oidParam(req.params.id), user: req.user._id });
  if (!l) throw new HttpError(404, 'Not found');
  res.json({ ok: true });
}));
router.post('/:id/repayments', validate(repaymentBody), asyncHandler(async (req, res) => {
  const l = await find(req);
  if (!l) throw new HttpError(404, 'Not found');
  const c = computeLoan(l.toObject());
  if (toPaise(req.body.amount) > toPaise(c.outstanding)) throw new HttpError(400, `Repayment exceeds the outstanding balance of ${c.outstanding}`);
  if (req.body.date < l.dateLent) throw new HttpError(400, 'Repayment date cannot be before the date lent');
  l.repayments.push(req.body);
  await l.save();
  res.status(201).json({ item: computeLoan(l.toObject()) });
}));
router.delete('/:id/repayments/:rid', asyncHandler(async (req, res) => {
  const l = await find(req);
  const r = l?.repayments.id(oidParam(req.params.rid));
  if (!r) throw new HttpError(404, 'Not found');
  r.deleteOne();
  await l.save();
  res.json({ item: computeLoan(l.toObject()) });
}));
// Records one final repayment for whatever is still owed, so the ledger stays the single source of truth.
router.post('/:id/mark-repaid', asyncHandler(async (req, res) => {
  const l = await find(req);
  if (!l) throw new HttpError(404, 'Not found');
  const c = computeLoan(l.toObject());
  if (c.outstanding > 0) {
    const date = new Date(`${todayStr()}T00:00:00Z`);
    l.repayments.push({ amount: fromPaise(toPaise(c.outstanding)), date: date < l.dateLent ? l.dateLent : date, note: 'Marked as repaid' });
    await l.save();
  }
  res.json({ item: computeLoan(l.toObject()) });
}));
router.post('/:id/archive', validate(z.object({ archived: z.boolean().default(true) })), asyncHandler(async (req, res) => {
  const l = await find(req);
  if (!l) throw new HttpError(404, 'Not found');
  l.archived = req.body.archived;
  await l.save();
  res.json({ item: computeLoan(l.toObject()), day: isoDay(new Date()) });
}));
export default router;
