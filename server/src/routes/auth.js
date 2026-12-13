import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { CURRENCIES } from '../constants.js';
import { User } from '../models/User.js';
import { Invite } from '../models/Invite.js';
import { USER_DATA } from '../models/index.js';
import { hashCode, inviteProblem } from '../utils/invites.js';
import { HttpError, asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, setSession, clearSession } from '../middleware/auth.js';

const router = Router();
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
const BCRYPT_COST = config.isTest ? 4 : 12;
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_COST);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.isTest ? 1000 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Try again later.' },
});

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');

const registerSchema = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_.]{3,30}$/, 'Username: 3-30 chars, letters, numbers, _ or .'),
  name: z.string().trim().max(60).optional().default(''),
  password,
  inviteCode: z.string().trim().max(100).optional().default(''),
}).strict();

const loginSchema = z.object({ username: z.string().trim().toLowerCase().max(30), password: z.string().max(72) }).strict();

const publicUser = (u) => ({ id: u._id, username: u.username, name: u.name, currency: u.currency, role: u.role });

// Public: lets the sign-in page show "create the owner account" on a brand-new install.
router.get('/status', asyncHandler(async (_req, res) => {
  res.json({ needsSetup: !(await User.exists({})) });
}));
const safeEqual = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
router.post('/register', authLimiter, validate(registerSchema), asyncHandler(async (req, res) => {
  const { username, name, password: pw, inviteCode } = req.body;
  const passwordHash = await bcrypt.hash(pw, BCRYPT_COST);
  const taken = new HttpError(409, 'Username already taken');
  if (await User.exists({ username })) throw taken;
  // First account on an empty database becomes the owner. In production it must present SETUP_TOKEN.
  if (!(await User.exists({}))) {
    if (config.setupToken ? !safeEqual(inviteCode, config.setupToken) : config.isProd) {
      throw new HttpError(403, config.setupToken ? 'Invalid setup token' : 'Initial setup is locked. Set SETUP_TOKEN on the server first.');
    }
    try {
      const owner = await User.create({ username, name, passwordHash, role: 'owner' });
      setSession(res, owner);
      return res.status(201).json({ user: publicUser(owner) });
    } catch (e) {
      if (e.code === 11000) throw taken;
      throw e;
    }
  }
  if (!config.allowRegistration) throw new HttpError(403, 'Registration is disabled');
  const hash = hashCode(inviteCode);
  const problem = inviteProblem(await Invite.findOne({ codeHash: hash }));
  if (problem) throw new HttpError(400, problem);
  // Atomic claim: only one concurrent request can take the last use of a code.
  const claimed = await Invite.findOneAndUpdate(
    { codeHash: hash, revokedAt: null, expiresAt: { $gt: new Date() }, $expr: { $lt: ['$uses', '$maxUses'] } },
    { $inc: { uses: 1 } }, { returnDocument: 'after' }
  );
  if (!claimed) throw new HttpError(400, 'This invitation code has already been used');
  try {
    const user = await User.create({ username, name, passwordHash });
    await Invite.updateOne({ _id: claimed._id }, { $push: { usedBy: user._id } });
    setSession(res, user);
    res.status(201).json({ user: publicUser(user) });
  } catch (e) {
    await Invite.updateOne({ _id: claimed._id }, { $inc: { uses: -1 } }); // give the use back
    if (e.code === 11000) throw taken;
    throw e;
  }
}));
router.post('/login', authLimiter, validate(loginSchema), asyncHandler(async (req, res) => {
  const { username, password: pw } = req.body;
  const user = await User.findOne({ username }).select('+passwordHash');
  const invalid = new HttpError(401, 'Invalid username or password');

  if (user?.lockUntil && user.lockUntil > new Date()) {
    throw new HttpError(429, 'Account temporarily locked due to failed attempts. Try again later.');
  }
  const ok = await bcrypt.compare(pw, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !ok) {
    if (user) {
      user.failedLogins += 1;
      if (user.failedLogins >= MAX_FAILS) { user.lockUntil = new Date(Date.now() + LOCK_MS); user.failedLogins = 0; }
      await user.save();
    }
    throw invalid;
  }
  if (user.failedLogins || user.lockUntil) { user.failedLogins = 0; user.lockUntil = undefined; await user.save(); }
  if (user.disabled) throw new HttpError(403, 'This account has been disabled. Contact the owner.');
  setSession(res, user);
  res.json({ user: publicUser(user) });
}));

router.post('/logout', (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

router.put('/profile', requireAuth, validate(z.object({
  name: z.string().trim().max(60),
  currency: z.enum(CURRENCIES),
}).strict()), asyncHandler(async (req, res) => {
  req.user.name = req.body.name;
  req.user.currency = req.body.currency;
  await req.user.save();
  res.json({ user: publicUser(req.user) });
}));

router.put('/password', authLimiter, requireAuth, validate(z.object({
  currentPassword: z.string().max(72),
  newPassword: password,
}).strict()), asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await bcrypt.compare(req.body.currentPassword, user.passwordHash))) throw new HttpError(400, 'Current password is incorrect');
  user.passwordHash = await bcrypt.hash(req.body.newPassword, BCRYPT_COST);
  user.tokenVersion += 1; // invalidates every other session
  await user.save();
  setSession(res, user);
  res.json({ ok: true });
}));

router.post('/logout-all', requireAuth, asyncHandler(async (req, res) => {
  req.user.tokenVersion += 1;
  await req.user.save();
  clearSession(res);
  res.json({ ok: true });
}));

router.get('/export', requireAuth, asyncHandler(async (req, res) => {
  const out = { exportedAt: new Date().toISOString(), user: publicUser(req.user) };
  for (const [key, Model] of Object.entries(USER_DATA)) out[key] = await Model.find({ user: req.user._id }).lean();
  res.setHeader('Content-Disposition', 'attachment; filename="my-finance-data.json"');
  res.json(out);
}));
router.delete('/account', authLimiter, requireAuth, validate(z.object({ password: z.string().max(72) }).strict()), asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await bcrypt.compare(req.body.password, user.passwordHash))) throw new HttpError(400, 'Password is incorrect');
  if (user.role === 'owner' && (await User.countDocuments({ _id: { $ne: user._id } }))) {
    throw new HttpError(409, 'The owner cannot delete the account while other users exist. Remove them first.');
  }
  await Promise.all(Object.values(USER_DATA).map((M) => M.deleteMany({ user: user._id })));
  await Invite.deleteMany({ createdBy: user._id });
  await user.deleteOne();
  clearSession(res);
  res.json({ ok: true });
}));
export default router;
