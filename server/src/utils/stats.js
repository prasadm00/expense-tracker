import { Transaction } from '../models/Transaction.js';
import { Recurring } from '../models/Recurring.js';
import { Investment } from '../models/Investment.js';
import { Loan } from '../models/Loan.js';
import { monthRange, shiftMonth, todayStr, isoDay } from './dates.js';
import { toPaise, fromPaise } from './money.js';
import { oid } from './validators.js';
import { netWorthSummary } from './networth.js';
import { computeLoan, loanTotals } from './loans.js';
import { serializeInvestment, investmentTotals } from './investments.js';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
const change = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

async function categoryTotals(uid, start, end) {
  const rows = await Transaction.aggregate([
    { $match: { user: uid, date: { $gte: start, $lt: end } } },
    { $group: { _id: { type: '$type', category: '$category' }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);
  return rows.map((r) => ({ type: r._id.type, category: r._id.category, total: toPaise(r.total), count: r.count }));
}

// Statistics for the `months` months ending at `month`, compared with the same number of months before.
export async function statistics(userId, month, months) {
  const uid = oid(userId);
  const first = shiftMonth(month, -(months - 1));
  const start = monthRange(first).start;
  const end = monthRange(month).end;
  const prevStart = monthRange(shiftMonth(first, -months)).start;
  const today = todayStr();
  const lastDay = new Date(Math.min(end.getTime() - 86400000, new Date(`${today}T00:00:00Z`).getTime()));
  const days = Math.max(1, Math.round((lastDay - start) / 86400000) + 1);
  const range = { $gte: start, $lt: end };

  const [byMonthRaw, cur, prev, methods, dows, top, dayTotals, rules, invDocs, loanDocs, nw] = await Promise.all([
    Transaction.aggregate([{ $match: { user: uid, date: range } }, { $group: { _id: { ym: { $dateToString: { format: '%Y-%m', date: '$date' } }, type: '$type' }, total: { $sum: '$amount' }, count: { $sum: 1 } } }]),
    categoryTotals(uid, start, end), categoryTotals(uid, prevStart, start),
    Transaction.aggregate([{ $match: { user: uid, type: 'expense', date: range } }, { $group: { _id: '$paymentMethod', total: { $sum: '$amount' }, count: { $sum: 1 } } }]),
    Transaction.aggregate([{ $match: { user: uid, type: 'expense', date: range } }, { $group: { _id: { $dayOfWeek: '$date' }, total: { $sum: '$amount' }, count: { $sum: 1 } } }]),
    Transaction.find({ user: uid, type: 'expense', date: range }).sort({ amount: -1 }).limit(5).lean(),
    Transaction.aggregate([{ $match: { user: uid, type: 'expense', date: range } }, { $group: { _id: '$date', total: { $sum: '$amount' } } }, { $sort: { total: -1 } }, { $limit: 1 }]),
    Recurring.find({ user: uid, active: true }).lean(),
    Investment.find({ user: uid }).populate('platform', 'name').lean(),
    Loan.find({ user: uid }).lean(),
    netWorthSummary(userId),
  ]);

  const monthly = [];
  for (let i = 0; i < months; i++) {
    const ym = shiftMonth(first, i);
    const get = (t, f = 'total') => byMonthRaw.find((r) => r._id.ym === ym && r._id.type === t)?.[f] || 0;
    const income = toPaise(get('income')); const expense = toPaise(get('expense'));
    monthly.push({ month: ym, income: fromPaise(income), expense: fromPaise(expense), savings: fromPaise(income - expense), savingsRate: pct(income - expense, income), count: get('income', 'count') + get('expense', 'count') });
  }
  const sum = (list, f) => list.reduce((a, x) => a + toPaise(x[f]), 0);
  const income = sum(monthly, 'income'); const expense = sum(monthly, 'expense');
  const prevIncome = prev.filter((r) => r.type === 'income').reduce((a, r) => a + r.total, 0);
  const prevExpense = prev.filter((r) => r.type === 'expense').reduce((a, r) => a + r.total, 0);
  const withData = monthly.filter((m) => m.count > 0);
  const avgDiv = Math.max(1, withData.length);
  const bestMonth = withData.length ? withData.reduce((a, b) => (b.savings > a.savings ? b : a)) : null;
  const worstSpend = withData.length ? withData.reduce((a, b) => (b.expense > a.expense ? b : a)) : null;

  const expCats = cur.filter((r) => r.type === 'expense').sort((a, b) => b.total - a.total);
  const prevCat = new Map(prev.filter((r) => r.type === 'expense').map((r) => [r.category, r.total]));
  const expenseCategories = expCats.map((r) => ({
    category: r.category, total: fromPaise(r.total), count: r.count, share: pct(r.total, expense),
    previous: fromPaise(prevCat.get(r.category) || 0), change: change(r.total, prevCat.get(r.category) || 0),
  }));
  const incomeCategories = cur.filter((r) => r.type === 'income').sort((a, b) => b.total - a.total)
    .map((r) => ({ category: r.category, total: fromPaise(r.total), count: r.count, share: pct(r.total, income) }));
  const movers = expenseCategories.filter((c) => c.previous > 0 || c.total > 0)
    .map((c) => ({ category: c.category, diff: fromPaise(toPaise(c.total) - toPaise(c.previous)), change: c.change }))
    .filter((c) => c.diff !== 0).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 5);

  const dowMap = new Map(dows.map((d) => [d._id, d]));
  const byWeekday = DOW.map((name, i) => ({ day: name, total: fromPaise(toPaise(dowMap.get(i + 1)?.total || 0)), count: dowMap.get(i + 1)?.count || 0 }));
  const expCount = expCats.reduce((a, r) => a + r.count, 0);

  // Monthly cost of active recurring rules (weekly = 52/12, yearly = 1/12 of the amount).
  const perMonth = (r) => Math.round(toPaise(r.amount) * (r.frequency === 'weekly' ? 52 / 12 : r.frequency === 'yearly' ? 1 / 12 : 1));
  const recurringIncome = rules.filter((r) => r.type === 'income').reduce((a, r) => a + perMonth(r), 0);
  const recurringExpense = rules.filter((r) => r.type === 'expense').reduce((a, r) => a + perMonth(r), 0);

  const invItems = invDocs.map(serializeInvestment);
  const withCost = invItems.filter((i) => i.investedAmount + i.fees > 0);
  const ranked = [...withCost].sort((a, b) => a.gainPercent - b.gainPercent);
  const pick = (i) => (i ? { id: i.id, name: i.name, gain: i.gain, gainPercent: i.gainPercent } : null);
  const loans = loanDocs.map((l) => computeLoan(l));
  const avgIncome = income / avgDiv; const avgExpense = expense / avgDiv;

  const insights = [];
  if (income > 0) insights.push(`You saved ${pct(income - expense, income)}% of your income over this period.`);
  if (expense > income && income > 0) insights.push('Your spending was higher than your income over this period.');
  if (expenseCategories[0]) insights.push(`${expenseCategories[0].category} was your largest expense, ${expenseCategories[0].share}% of all spending.`);
  const up = movers.find((m) => m.diff > 0 && m.change !== null);
  if (up) insights.push(`${up.category} spending is up ${up.change}% compared with the previous ${months} months.`);
  const byDay = byWeekday.filter((d) => d.total > 0).sort((a, b) => b.total - a.total)[0];
  if (byDay) insights.push(`You spend the most on ${byDay.day}days.`);
  if (recurringExpense > avgExpense * 0.5 && avgExpense > 0) insights.push('Recurring payments make up more than half of your average monthly spending.');
  if (loans.some((l) => l.status === 'overdue' && !l.archived)) insights.push('Some money you lent is overdue.');

  return {
    range: { from: first, to: month, months, days },
    totals: {
      income: fromPaise(income), expense: fromPaise(expense), savings: fromPaise(income - expense), savingsRate: pct(income - expense, income),
      incomeChange: change(income, prevIncome), expenseChange: change(expense, prevExpense), transactions: expCount + incomeCategories.reduce((a, r) => a + r.count, 0),
    },
    averages: {
      monthlyIncome: fromPaise(Math.round(income / avgDiv)), monthlyExpense: fromPaise(Math.round(expense / avgDiv)), monthlySavings: fromPaise(Math.round((income - expense) / avgDiv)),
      dailySpend: fromPaise(Math.round(expense / days)), averageExpense: expCount ? fromPaise(Math.round(expense / expCount)) : 0,
    },
    highlights: {
      bestSavingsMonth: bestMonth && { month: bestMonth.month, savings: bestMonth.savings },
      highestSpendMonth: worstSpend && { month: worstSpend.month, expense: worstSpend.expense },
      highestSpendDay: dayTotals[0] ? { date: isoDay(dayTotals[0]._id), total: fromPaise(toPaise(dayTotals[0].total)) } : null,
      monthsOverspent: monthly.filter((m) => m.expense > m.income && m.count > 0).length,
    },
    monthly, expenseCategories, incomeCategories, movers, byWeekday,
    byMethod: methods.map((m) => ({ method: m._id, total: fromPaise(toPaise(m.total)), count: m.count, share: pct(toPaise(m.total), expense) })).sort((a, b) => b.total - a.total),
    topExpenses: top.map((t) => ({ id: t._id, date: isoDay(t.date), category: t.category, amount: t.amount, note: t.note })),
    commitments: { monthlyIncome: fromPaise(recurringIncome), monthlyExpense: fromPaise(recurringExpense), activeRules: rules.length, shareOfAvgExpense: avgExpense > 0 ? pct(recurringExpense, avgExpense) : null },
    netWorth: { netWorth: nw.netWorth, assets: nw.assets.total, liabilities: nw.liabilities.total },
    lent: loanTotals(loans, today),
    investments: {
      totals: investmentTotals(invItems),
      byType: Object.values(invItems.reduce((m, i) => { m[i.type] ??= { type: i.type, current: 0 }; m[i.type].current += toPaise(i.currentValue); return m; }, {})).map((g) => ({ type: g.type, current: fromPaise(g.current) })),
      best: pick(ranked[ranked.length - 1]),
      worst: ranked.length > 1 ? pick(ranked[0]) : null,
    },
    insights,
  };
}
