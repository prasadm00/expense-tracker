import mongoose from 'mongoose';
import { PAYMENT_METHODS } from '../constants.js';
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['income', 'expense'], required: true },
    amount: { type: Number, required: true, min: 0 },
    category: { type: String, required: true },
    date: { type: Date, required: true },
    note: { type: String, trim: true, maxlength: 200, default: '' },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, default: 'upi' },
    recurring: { type: mongoose.Schema.Types.ObjectId, ref: 'Recurring' },
  },
  { timestamps: true }
);
schema.index({ user: 1, date: -1 });
schema.index({ user: 1, type: 1, category: 1 });
// One generated transaction per rule per date: stops duplicates if generation runs twice or concurrently.
schema.index({ user: 1, recurring: 1, date: 1 }, { unique: true, partialFilterExpression: { recurring: { $exists: true } } });
export const Transaction = mongoose.model('Transaction', schema);
