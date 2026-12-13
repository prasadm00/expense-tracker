import { Investment } from '../models/Investment.js';
import { Loan } from '../models/Loan.js';
import { NetWorthItem } from '../models/NetWorthItem.js';
import { computeLoan } from './loans.js';
import { toPaise, fromPaise } from './money.js';
// Estimated net worth = manual assets + investment values + money owed to you - liabilities.
// Cash balance implied by income and expense records is deliberately NOT added: add your real cash
// and bank balances as assets instead, otherwise they would be counted twice.
// Money you lend is not an expense. It leaves your cash, so you record the reduced cash as an asset and
// count the outstanding loan once, as "money lent".
export async function netWorthSummary(userId) {
  const [items, investments, loans] = await Promise.all([
    NetWorthItem.find({ user: userId }).lean(),
    Investment.find({ user: userId }).lean(),
    Loan.find({ user: userId, archived: false }).lean(),
  ]);
  const sumKind = (k) => items.filter((i) => i.kind === k).reduce((a, i) => a + toPaise(i.value), 0);
  const assetsP = sumKind('asset');
  const liabP = sumKind('liability');
  const invP = investments.reduce((a, i) => a + toPaise(i.currentValue), 0);
  const lentP = loans.map((l) => computeLoan(l)).reduce((a, l) => a + toPaise(l.outstanding), 0);
  return {
    assets: { manual: fromPaise(assetsP), investments: fromPaise(invP), lent: fromPaise(lentP), total: fromPaise(assetsP + invP + lentP) },
    liabilities: { manual: fromPaise(liabP), total: fromPaise(liabP) },
    netWorth: fromPaise(assetsP + invP + lentP - liabP),
    included: [
      'Assets and liabilities you add on the Net worth page',
      'Current value of your investments (as you entered it)',
      'Outstanding balance of money you have lent (archived loans excluded)',
    ],
    excluded: ['The running balance of income minus expenses (add your real bank and cash balances as assets instead)'],
  };
}
