import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../constants.js';
import { Category } from '../models/Category.js';
import { HttpError } from '../middleware/error.js';
export async function categoryLists(userId) {
  const custom = await Category.find({ user: userId }).sort({ name: 1 }).lean();
  const names = (type) => custom.filter((c) => c.type === type).map((c) => c.name);
  return {
    expense: [...EXPENSE_CATEGORIES, ...names('expense')],
    income: [...INCOME_CATEGORIES, ...names('income')],
    custom: custom.map((c) => ({ id: c._id, type: c.type, name: c.name })),
  };
}
export async function assertCategory(userId, type, category) {
  const lists = await categoryLists(userId);
  if (!lists[type].includes(category)) throw new HttpError(400, `Unknown ${type} category "${category}"`);
}
