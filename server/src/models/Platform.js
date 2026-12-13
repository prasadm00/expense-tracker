import mongoose from 'mongoose';
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    nameKey: { type: String, required: true }, // lower-case name for unique checks
    archived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
schema.index({ user: 1, nameKey: 1 }, { unique: true });
export const Platform = mongoose.model('Platform', schema);
