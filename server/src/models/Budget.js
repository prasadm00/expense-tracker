import mongoose from 'mongoose';
import { NO_BUDGET_START } from '../constants.js';
// A budget row applies from `month` onwards until a later row for the same category replaces it.
// Editing a limit therefore creates or updates the row for the chosen month only, so past months keep
// their original limits. `removed` rows stop a budget from a month onwards.
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    category: { type: String, required: true },
    month: { type: String, required: true, default: NO_BUDGET_START },
    limit: { type: Number, required: true, min: 0 },
    carryOver: { type: Boolean, default: false },
    removed: { type: Boolean, default: false },
  },
  { timestamps: true }
);
schema.index({ user: 1, category: 1, month: 1 }, { unique: true });
export const Budget = mongoose.model('Budget', schema);
