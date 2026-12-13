import mongoose from 'mongoose';
import { INVESTMENT_TYPES } from '../constants.js';
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    platform: { type: mongoose.Schema.Types.ObjectId, ref: 'Platform', index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    type: { type: String, enum: INVESTMENT_TYPES, required: true },
    quantity: { type: Number, min: 0 },
    purchasePrice: { type: Number, min: 0 },
    investedAmount: { type: Number, required: true, min: 0 },
    fees: { type: Number, min: 0, default: 0 },
    currentValue: { type: Number, required: true, min: 0 },
    valueUpdatedAt: { type: Date },
    // Manually entered valuations, newest last. Capped in the route.
    valuations: [{ _id: false, date: Date, value: Number }],
    buyDate: { type: Date, required: true },
    notes: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { timestamps: true }
);
export const Investment = mongoose.model('Investment', schema);
