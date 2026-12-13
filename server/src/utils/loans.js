import { toPaise, fromPaise } from './money.js';
import { todayStr, isoDay, daysBetween } from './dates.js';
// Everything is derived from the principal, agreed interest and the repayment list, never stored.
export function computeLoan(loan, today = todayStr()) {
  const principalP = toPaise(loan.principal);
  const interestP = toPaise(loan.interestAmount);
  const repaidP = (loan.repayments || []).reduce((a, r) => a + toPaise(r.amount), 0);
  const dueP = principalP + interestP;
  const outstandingP = Math.max(0, dueP - repaidP);
  const expected = loan.expectedDate ? isoDay(new Date(loan.expectedDate)) : null;
  let status = 'active';
  if (outstandingP === 0) status = 'repaid';
  else if (expected && expected < today) status = 'overdue';
  else if (repaidP > 0) status = 'partially_repaid';
  const daysToDue = expected ? daysBetween(new Date(`${today}T00:00:00Z`), new Date(`${expected}T00:00:00Z`)) : null;
  return {
    id: loan._id, person: loan.person, contact: loan.contact, reason: loan.reason, notes: loan.notes,
    principal: loan.principal, interestRate: loan.interestRate ?? null, interestAmount: loan.interestAmount || 0,
    totalDue: fromPaise(dueP), repaid: fromPaise(repaidP), outstanding: fromPaise(outstandingP),
    dateLent: isoDay(new Date(loan.dateLent)), expectedDate: expected, daysToDue, status, archived: !!loan.archived,
    repayments: (loan.repayments || []).map((r) => ({ id: r._id, amount: r.amount, date: isoDay(new Date(r.date)), note: r.note }))
      .sort((a, b) => (a.date < b.date ? 1 : -1)),
  };
}
// Simple interest to the expected date, only when the user gave a rate and no explicit amount.
export function interestFromRate(principal, ratePct, dateLent, expectedDate) {
  if (!ratePct || !expectedDate) return 0;
  const days = Math.max(0, daysBetween(new Date(dateLent), new Date(expectedDate)));
  return fromPaise(Math.round((toPaise(principal) * ratePct * days) / (100 * 365)));
}
export function loanTotals(computed, today = todayStr()) {
  const open = computed.filter((l) => !l.archived);
  const sum = (list, f) => fromPaise(list.reduce((a, l) => a + toPaise(f(l)), 0));
  const unpaid = open.filter((l) => l.outstanding > 0);
  return {
    lent: sum(open, (l) => l.principal), repaid: sum(open, (l) => l.repaid), outstanding: sum(unpaid, (l) => l.outstanding),
    overdue: unpaid.filter((l) => l.status === 'overdue').length,
    dueSoon: unpaid.filter((l) => l.expectedDate && l.expectedDate >= today && l.daysToDue <= 30).length,
  };
}
