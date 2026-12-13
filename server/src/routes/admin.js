import { Router } from 'express';
import { z } from 'zod';
import { Invite } from '../models/Invite.js';
import { User } from '../models/User.js';
import { HttpError, asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { newCode, hashCode, inviteProblem } from '../utils/invites.js';
import { oidParam } from '../utils/validators.js';
const router = Router();
// Owner-only. Admin endpoints expose account metadata only, never anyone's financial records.
const serInvite = (i) => ({
  id: i._id, hint: i.hint, label: i.label, createdAt: i.createdAt, expiresAt: i.expiresAt,
  maxUses: i.maxUses, uses: i.uses, revokedAt: i.revokedAt || null,
  status: inviteProblem(i) ? (i.revokedAt ? 'revoked' : i.expiresAt <= new Date() ? 'expired' : 'used') : 'active',
});
router.get('/invites', asyncHandler(async (req, res) => {
  const items = await Invite.find({ createdBy: req.user._id }).sort({ createdAt: -1 }).limit(200).lean();
  res.json({ items: items.map(serInvite) });
}));
router.post('/invites', validate(z.object({
  label: z.string().trim().max(60).optional().default(''),
  expiresInDays: z.coerce.number().int().min(1).max(90).default(7),
  maxUses: z.coerce.number().int().min(1).max(10).default(1),
}).strict()), asyncHandler(async (req, res) => {
  const code = newCode();
  const invite = await Invite.create({
    codeHash: hashCode(code), hint: code.slice(-4), label: req.body.label, createdBy: req.user._id,
    expiresAt: new Date(Date.now() + req.body.expiresInDays * 86400000), maxUses: req.body.maxUses,
  });
  res.setHeader('Cache-Control', 'no-store');
  res.status(201).json({ item: serInvite(invite), code }); // the only time the plain code is returned
}));
router.post('/invites/:id/revoke', asyncHandler(async (req, res) => {
  const i = await Invite.findOneAndUpdate({ _id: oidParam(req.params.id), createdBy: req.user._id }, { revokedAt: new Date() }, { returnDocument: 'after' });
  if (!i) throw new HttpError(404, 'Not found');
  res.json({ item: serInvite(i) });
}));
router.get('/users', asyncHandler(async (_req, res) => {
  const users = await User.find().sort({ createdAt: 1 }).lean();
  res.json({ items: users.map((u) => ({ id: u._id, username: u.username, name: u.name, role: u.role, disabled: !!u.disabled, createdAt: u.createdAt })) });
}));
const setDisabled = (disabled) => asyncHandler(async (req, res) => {
  const u = await User.findById(oidParam(req.params.id));
  if (!u) throw new HttpError(404, 'Not found');
  if (u.role === 'owner') throw new HttpError(400, 'The owner account cannot be disabled');
  u.disabled = disabled;
  if (disabled) u.tokenVersion += 1; // signs the user out everywhere immediately
  await u.save();
  res.json({ ok: true, disabled });
});
router.post('/users/:id/disable', setDisabled(true));
router.post('/users/:id/enable', setDisabled(false));
export default router;
