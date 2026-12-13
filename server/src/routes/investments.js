import { Router } from 'express';
import { z } from 'zod';
import { INVESTMENT_TYPES } from '../constants.js';
import { Investment } from '../models/Investment.js';
import { Platform } from '../models/Platform.js';
import { HttpError, asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { moneySchema, dateField, oidParam } from '../utils/validators.js';
import { serializeInvestment, investmentTotals } from '../utils/investments.js';
import { toPaise, fromPaise } from '../utils/money.js';
const router = Router();
const MAX_VALUATIONS = 60;
const emptyToUndef = (s) => z.union([z.literal('').transform(() => undefined), z.null().transform(() => undefined), s]).optional();
const bodySchema = z.object({
  name: z.string().trim().min(1).max(100),
  type: z.enum(INVESTMENT_TYPES),
  platform: emptyToUndef(z.string()),
  quantity: emptyToUndef(z.coerce.number().min(0).max(1e12)),
  purchasePrice: emptyToUndef(moneySchema(1e12, { allowZero: true })),
  investedAmount: moneySchema(1e13, { allowZero: true }),
  fees: emptyToUndef(moneySchema(1e12, { allowZero: true })),
  currentValue: moneySchema(1e13, { allowZero: true }),
  buyDate: dateField(),
  notes: z.string().trim().max(300).optional().default(''),
}).strict();
async function checkPlatform(req, current) {
  const id = req.body.platform;
  if (!id) return;
  const p = await Platform.findOne({ _id: oidParam(id), user: req.user._id });
  if (!p) throw new HttpError(400, 'Unknown investment platform');
  if (p.archived && String(current) !== String(p._id)) throw new HttpError(400, 'That platform is archived. Restore it or choose another');
}
const load = (req, id) => Investment.findOne({ _id: oidParam(id), user: req.user._id }).populate('platform', 'name');
const withPlatform = (doc) => doc.populate('platform', 'name');
router.get('/', asyncHandler(async (req, res) => {
  const docs = await Investment.find({ user: req.user._id }).sort({ buyDate: -1 }).populate('platform', 'name').lean();
  const items = docs.map(serializeInvestment);
  const group = (keyOf, labelOf) => {
    const m = new Map();
    for (const i of items) {
      const k = keyOf(i);
      const g = m.get(k) || { key: k, label: labelOf(i), invested: 0, current: 0 };
      g.invested += toPaise(i.investedAmount) + toPaise(i.fees); g.current += toPaise(i.currentValue);
      m.set(k, g);
    }
    return [...m.values()].map((g) => ({ ...g, invested: fromPaise(g.invested), current: fromPaise(g.current) }));
  };
  res.json({
    items,
    totals: investmentTotals(items),
    allocation: group((i) => i.type, (i) => i.type).map((g) => ({ type: g.key, invested: g.invested, current: g.current })),
    byPlatform: group((i) => i.platform || 'none', (i) => i.platformName || 'No platform'),
    disclaimer: 'Values are entered by you and are not live market prices. This app is not connected to any broker.',
  });
}));
router.post('/', validate(bodySchema), asyncHandler(async (req, res) => {
  await checkPlatform(req);
  const now = new Date();
  const i = await Investment.create({ ...req.body, user: req.user._id, valueUpdatedAt: now, valuations: [{ date: now, value: req.body.currentValue }] });
  res.status(201).json({ item: serializeInvestment(await withPlatform(i)) });
}));
router.put('/:id', validate(bodySchema), asyncHandler(async (req, res) => {
  const i = await Investment.findOne({ _id: oidParam(req.params.id), user: req.user._id });
  if (!i) throw new HttpError(404, 'Not found');
  await checkPlatform(req, i.platform);
  const valueChanged = toPaise(i.currentValue) !== toPaise(req.body.currentValue);
  i.set({ ...req.body, platform: req.body.platform || undefined, quantity: req.body.quantity ?? undefined, purchasePrice: req.body.purchasePrice ?? undefined, fees: req.body.fees ?? 0 });
  if (valueChanged) recordValue(i, req.body.currentValue);
  await i.save();
  res.json({ item: serializeInvestment(await withPlatform(i)) });
}));
function recordValue(i, value) {
  i.valueUpdatedAt = new Date();
  i.valuations.push({ date: i.valueUpdatedAt, value });
  if (i.valuations.length > MAX_VALUATIONS) i.valuations.splice(0, i.valuations.length - MAX_VALUATIONS);
}
// Quick "update value" action for the common case of refreshing a manual valuation.
router.post('/:id/value', validate(z.object({ currentValue: moneySchema(1e13, { allowZero: true }) }).strict()), asyncHandler(async (req, res) => {
  const i = await load(req, req.params.id);
  if (!i) throw new HttpError(404, 'Not found');
  i.currentValue = req.body.currentValue;
  recordValue(i, req.body.currentValue);
  await i.save();
  res.json({ item: serializeInvestment(i) });
}));
router.delete('/:id', asyncHandler(async (req, res) => {
  const i = await Investment.findOneAndDelete({ _id: oidParam(req.params.id), user: req.user._id });
  if (!i) throw new HttpError(404, 'Not found');
  res.json({ ok: true });
}));
export default router;
