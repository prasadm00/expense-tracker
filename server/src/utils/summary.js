import { Transaction } from '../models/Transaction.js';
import { Investment } from '../models/Investment.js';
import { Loan } from '../models/Loan.js';
import { monthRange, shiftMonth, todayStr } from './dates.js';
import { toPaise, fromPaise } from './money.js';
import { oid } from './validators.js';
import { budgetStatus } from './budget.js';
import { netWorthSummary } from './networth.js';
import { computeLoan, loanTotals } from './loans.js';
import { investmentTotals, serializeInvestment } from './investments.js';
import { OVERALL_BUDGET } from '../constants.js';
export { budgetStatus };
export function serializeTx(t) {
  return {
    id: t._id, type: t.type, amount: t.amount, category: t.category, date: t.date.toISOString().slice(0, 10),
    note: t.note, paymentMethod: t.paymentMethod, recurring: !!t.recurring,
  };
}
async function totalsFor(uid, month) {
  const { start, end } = monthRange(month);
  const rows = await Transaction.aggregate([
    { $match: { user: uid, date: { $gte: start, $lt: end } } },
    { $group: { _id: { type: '$type', category: '$category' }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);
  let income = 0; let expense = 0;
  const expenseByCategory = []; const incomeByCategory = [];
  for (const row of rows) {
    const item = { category: row._id.category, total: fromPaise(toPaise(row.total)), count: row.count };
    if (row._id.type === 'income') { income += toPaise(row.total); incomeByCategory.push(item); } else { expense += toPaise(row.total); expenseByCategory.push(item); }
  }
  expenseByCategory.sort((a, b) => b.total - a.total);
  incomeByCategory.sort((a, b) => b.total - a.total);
  return { income, expense, expenseByCategory, incomeByCategory };
}
const pctChange = (now, before) => (before ? Math.round(((now - before) / before) * 100) : null);
export async function monthSummary(userId, month) {
  const uid = oid(userId);
  const { y, m } = monthRange(month);
  const prevMonth = shiftMonth(month, -1);
  const trendStart = new Date(Date.UTC(y, m - 6, 1));
  const { end } = monthRange(month);
  const [cur, prev, trendRaw, recent, budgets, netWorth, loans, investments] = await Promise.all([
    totalsFor(uid, month), totalsFor(uid, prevMonth),
    Transaction.aggregate([
      { $match: { user: uid, date: { $gte: trendStart, $lt: end } } },
      { $group: { _id: { ym: { $dateToString: { format: '%Y-%m', date: '$date' } }, type: '$type' }, total: { $sum: '$amount' } } },
    ]),
    Transaction.find({ user: uid }).sort({ date: -1, createdAt: -1 }).limit(6).lean(),
    budgetStatus(userId, month), netWorthSummary(userId),
    Loan.find({ user: uid, archived: false }).lean(), Investment.find({ user: uid }).populate('platform', 'name').lean(),
  ]);
  const trend = [];
  for (let i = 0; i < 6; i++) {
    const ym = shiftMonth(month, i - 5);
    const get = (type) => fromPaise(toPaise(trendRaw.find((t) => t._id.ym === ym && t._id.type === type)?.total || 0));
    trend.push({ month: ym, income: get('income'), expense: get('expense') });
  }
  const overall = budgets.find((b) => b.category === OVERALL_BUDGET);
  const budgetRemaining = budgets.length ? (overall ? overall.remaining : fromPaise(budgets.reduce((a, b) => a + toPaise(b.remaining), 0))) : null;
  const computedLoans = loans.map((l) => computeLoan(l));
  const today = todayStr();
  const invItems = investments.map(serializeInvestment);
  return {
    month,
    income: fromPaise(cur.income), expense: fromPaise(cur.expense), savings: fromPaise(cur.income - cur.expense),
    savingsRate: cur.income > 0 ? Math.round(((cur.income - cur.expense) / cur.income) * 100) : 0,
    previous: {
      month: prevMonth, income: fromPaise(prev.income), expense: fromPaise(prev.expense), savings: fromPaise(prev.income - prev.expense),
      incomeChange: pctChange(cur.income, prev.income), expenseChange: pctChange(cur.expense, prev.expense),
    },
    expenseByCategory: cur.expenseByCategory, incomeByCategory: cur.incomeByCategory, trend, budgets, budgetRemaining,
    recent: recent.map(serializeTx),
    netWorth,
    lent: {
      ...loanTotals(computedLoans, today),
      upcoming: computedLoans.filter((l) => l.outstanding > 0 && l.expectedDate).sort((a, b) => (a.expectedDate < b.expectedDate ? -1 : 1)).slice(0, 5)
        .map((l) => ({ id: l.id, person: l.person, outstanding: l.outstanding, expectedDate: l.expectedDate, status: l.status })),
    },
    investments: { totals: investmentTotals(invItems), recentChanges: invItems.filter((i) => i.lastChange).sort((a, b) => (a.valueUpdatedAt < b.valueUpdatedAt ? 1 : -1)).slice(0, 5)
      .map((i) => ({ id: i.id, name: i.name, platform: i.platformName, currentValue: i.currentValue, change: i.lastChange.amount, date: i.valueUpdatedAt })) },
  };
}
