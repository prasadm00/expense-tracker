import mongoose from 'mongoose';
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: ['asset', 'liability'], required: true },
    category: { type: String, required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    value: { type: Number, required: true, min: 0 },
    notes: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { timestamps: true }
);
export const NetWorthItem = mongoose.model('NetWorthItem', schema);
