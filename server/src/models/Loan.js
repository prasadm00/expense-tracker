import mongoose from 'mongoose';
const repayment = new mongoose.Schema(
  {
    amount: { type: Number, required: true, min: 0 },
    date: { type: Date, required: true },
    note: { type: String, trim: true, maxlength: 200, default: '' },
  },
  { timestamps: true }
);
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    person: { type: String, required: true, trim: true, maxlength: 80 },
    contact: { type: String, trim: true, maxlength: 120, default: '' },
    principal: { type: Number, required: true, min: 0 },
    dateLent: { type: Date, required: true },
    reason: { type: String, trim: true, maxlength: 200, default: '' },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    expectedDate: { type: Date },
    interestRate: { type: Number, min: 0, max: 1000 }, // % per year, simple interest
    interestAmount: { type: Number, min: 0, default: 0 },
    repayments: [repayment],
    archived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
export const Loan = mongoose.model('Loan', schema);
