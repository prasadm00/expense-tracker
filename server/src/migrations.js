import { Budget } from './models/Budget.js';
import { User } from './models/User.js';
import { NO_BUDGET_START } from './constants.js';
// Idempotent upgrades for data created by earlier versions. Safe to run on every start.
export async function runMigrations() {
  // 1. Budgets used to be one row per category. They are now one row per category and month.
  try { await Budget.collection.dropIndex('user_1_category_1'); } catch { /* already gone or never existed */ }
  await Budget.updateMany({ month: { $exists: false } }, { $set: { month: NO_BUDGET_START, carryOver: false, removed: false } });
  await Budget.syncIndexes();
  // 2. Older deployments had no roles. The earliest usable account becomes the owner so someone can issue invites.
  // updateOne skips document validation, so odd legacy records (for example without a username) cannot crash startup.
  if (!(await User.exists({ role: 'owner' }))) {
    const first = await User.findOne({ username: { $type: 'string' } }).sort({ createdAt: 1, _id: 1 }).select('_id').lean();
    if (first) await User.updateOne({ _id: first._id }, { $set: { role: 'owner' } });
    else if (await User.exists({})) console.warn('Users exist but none has a username, so no owner was assigned. Check the users collection.');
  }
}
