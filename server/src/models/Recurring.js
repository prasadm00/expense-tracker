import mongoose from 'mongoose';
import { PAYMENT_METHODS, FREQUENCIES } from '../constants.js';
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['income', 'expense'], required: true },
    amount: { type: Number, required: true, min: 0 },
    category: { type: String, required: true },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, default: 'upi' },
    note: { type: String, trim: true, maxlength: 200, default: '' },
    frequency: { type: String, enum: FREQUENCIES, required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date },
    generated: { type: Number, default: 0 }, // occurrences created so far; next date derives from it
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
export const Recurring = mongoose.model('Recurring', schema);
