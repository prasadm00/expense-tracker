import mongoose from 'mongoose';
import { CURRENCIES } from '../constants.js';
const schema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, trim: true, maxlength: 60, default: '' },
    passwordHash: { type: String, required: true, select: false },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    role: { type: String, enum: ['owner', 'user'], default: 'user' },
    disabled: { type: Boolean, default: false },
    tokenVersion: { type: Number, default: 0 },
    failedLogins: { type: Number, default: 0 },
    lockUntil: { type: Date },
  },
  { timestamps: true }
);
export const User = mongoose.model('User', schema);
