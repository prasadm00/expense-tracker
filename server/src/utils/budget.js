import { Budget } from '../models/Budget.js';
import { Transaction } from '../models/Transaction.js';
import { NO_BUDGET_START, OVERALL_BUDGET } from '../constants.js';
import { monthRange, shiftMonth } from './dates.js';
import { toPaise, fromPaise } from './money.js';
import { oid } from './validators.js';
const CARRY_WINDOW = 24; // months of history used to work out carried-over amounts
const key = (ym, cat) => `${ym}|${cat}`;
async function spentByMonth(userId, fromMonth, toMonthExclusive) {
  const rows = await Transaction.aggregate([
    { $match: { user: oid(userId), type: 'expense', date: { $gte: monthRange(fromMonth).start, $lt: monthRange(toMonthExclusive).start } } },
    { $group: { _id: { ym: { $dateToString: { format: '%Y-%m', date: '$date' } }, category: '$category' }, total: { $sum: '$amount' } } },
  ]);
  const map = new Map();
  for (const r of rows) {
    map.set(key(r._id.ym, r._id.category), (map.get(key(r._id.ym, r._id.category)) || 0) + toPaise(r.total));
    map.set(key(r._id.ym, OVERALL_BUDGET), (map.get(key(r._id.ym, OVERALL_BUDGET)) || 0) + toPaise(r.total));
  }
  return map;
}
// Budget status for one month. Limits come from the budget rows in force at that month, so changing a
// limit today never rewrites what a past month looked like.
export async function budgetStatus(userId, month) {
  const next = shiftMonth(month, 1);
  const docs = await Budget.find({ user: userId, month: { $lte: month } }).sort({ month: 1 }).lean();
  const byCat = new Map();
  for (const d of docs) byCat.set(d.category, [...(byCat.get(d.category) || []), d]);
  const docAt = (list, m) => { let hit = null; for (const d of list) if (d.month <= m) hit = d; return hit && !hit.removed ? hit : null; };
  const active = [...byCat].filter(([, list]) => docAt(list, month));
  if (!active.length) return [];
  const windowStart = shiftMonth(month, -CARRY_WINDOW);
  const needsCarry = active.some(([, list]) => docAt(list, month).carryOver);
  const spent = await spentByMonth(userId, needsCarry ? windowStart : month, next);
  const items = active.map(([category, list]) => {
    const doc = docAt(list, month);
    let carry = 0;
    if (doc.carryOver) {
      for (let m = windowStart; m < month; m = shiftMonth(m, 1)) {
        const d = docAt(list, m);
        if (!d) { carry = 0; continue; }
        const avail = toPaise(d.limit) + carry;
        carry = d.carryOver ? Math.max(0, avail - (spent.get(key(m, category)) || 0)) : 0;
      }
    }
    const limitP = toPaise(doc.limit);
    const availP = limitP + carry;
    const spentP = spent.get(key(month, category)) || 0;
    return {
      id: doc._id, category, limit: doc.limit, carried: fromPaise(carry), available: fromPaise(availP),
      spent: fromPaise(spentP), remaining: fromPaise(availP - spentP),
      percent: availP ? Math.round((spentP / availP) * 100) : spentP > 0 ? 100 : 0,
      carryOver: !!doc.carryOver, since: doc.month === NO_BUDGET_START ? null : doc.month,
      editableHere: doc.month === month,
    };
  });
  return items.sort((a, b) => (a.category === OVERALL_BUDGET ? -1 : b.category === OVERALL_BUDGET ? 1 : a.category.localeCompare(b.category)));
}
