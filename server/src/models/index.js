import { Transaction } from './Transaction.js';
import { Budget } from './Budget.js';
import { Investment } from './Investment.js';
import { Category } from './Category.js';
import { Recurring } from './Recurring.js';
import { Loan } from './Loan.js';
import { Platform } from './Platform.js';
import { NetWorthItem } from './NetWorthItem.js';
// Every collection that holds a user's own data (used for export and account deletion).
export const USER_DATA = {
  transactions: Transaction, budgets: Budget, investments: Investment, categories: Category,
  recurring: Recurring, loans: Loan, platforms: Platform, netWorthItems: NetWorthItem,
};
