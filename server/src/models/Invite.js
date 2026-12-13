import mongoose from 'mongoose';
// The plain code is shown once at creation. Only its SHA-256 hash is stored.
const schema = new mongoose.Schema(
  {
    codeHash: { type: String, required: true, unique: true },
    hint: { type: String, required: true }, // last 4 characters, to tell codes apart in the admin list
    label: { type: String, trim: true, maxlength: 60, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
    maxUses: { type: Number, default: 1, min: 1, max: 10 },
    uses: { type: Number, default: 0 },
    usedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    revokedAt: { type: Date },
  },
  { timestamps: true }
);
export const Invite = mongoose.model('Invite', schema);
