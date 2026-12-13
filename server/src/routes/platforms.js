import { Router } from 'express';
import { z } from 'zod';
import { Platform } from '../models/Platform.js';
import { Investment } from '../models/Investment.js';
import { HttpError, asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { oidParam } from '../utils/validators.js';
const router = Router();
// Platform names are user data. Nothing here (or anywhere else) assumes a fixed list of brokers.
const name = z.string().trim().min(1).max(60);
const ser = (p, count = 0) => ({ id: p._id, name: p.name, archived: !!p.archived, investments: count });
async function counts(userId) {
  const rows = await Investment.aggregate([{ $match: { user: userId, platform: { $ne: null } } }, { $group: { _id: '$platform', n: { $sum: 1 } } }]);
  return new Map(rows.map((r) => [String(r._id), r.n]));
}
const dupe = (e) => { if (e.code === 11000) throw new HttpError(409, 'You already have a platform with that name'); throw e; };
router.get('/', asyncHandler(async (req, res) => {
  const [items, n] = await Promise.all([Platform.find({ user: req.user._id }).sort({ nameKey: 1 }).lean(), counts(req.user._id)]);
  res.json({ items: items.map((p) => ser(p, n.get(String(p._id)) || 0)) });
}));
router.post('/', validate(z.object({ name }).strict()), asyncHandler(async (req, res) => {
  try {
    const p = await Platform.create({ user: req.user._id, name: req.body.name, nameKey: req.body.name.toLowerCase() });
    res.status(201).json({ item: ser(p) });
  } catch (e) { dupe(e); }
}));
// Rename and/or archive. Archiving keeps every historical investment record.
router.put('/:id', validate(z.object({ name: name.optional(), archived: z.boolean().optional() }).strict()), asyncHandler(async (req, res) => {
  const p = await Platform.findOne({ _id: oidParam(req.params.id), user: req.user._id });
  if (!p) throw new HttpError(404, 'Not found');
  if (req.body.name) { p.name = req.body.name; p.nameKey = req.body.name.toLowerCase(); }
  if (req.body.archived !== undefined) p.archived = req.body.archived;
  try { await p.save(); } catch (e) { dupe(e); }
  res.json({ item: ser(p, (await counts(req.user._id)).get(String(p._id)) || 0) });
}));
// Without ?reassignTo the server refuses to remove a platform that still has investments.
router.delete('/:id', validate(z.object({ reassignTo: z.string().optional() }), 'query'), asyncHandler(async (req, res) => {
  const p = await Platform.findOne({ _id: oidParam(req.params.id), user: req.user._id });
  if (!p) throw new HttpError(404, 'Not found');
  const n = await Investment.countDocuments({ user: req.user._id, platform: p._id });
  if (n) {
    const { reassignTo } = req.query;
    if (!reassignTo) throw new HttpError(409, `${n} investment(s) still use "${p.name}". Move them to another platform, or archive this platform to keep the history.`);
    if (reassignTo === 'none') await Investment.updateMany({ user: req.user._id, platform: p._id }, { $unset: { platform: 1 } });
    else {
      const target = await Platform.findOne({ _id: oidParam(reassignTo), user: req.user._id, archived: false });
      if (!target || String(target._id) === String(p._id)) throw new HttpError(400, 'Choose a different, active platform to move the investments to');
      await Investment.updateMany({ user: req.user._id, platform: p._id }, { platform: target._id });
    }
  }
  await p.deleteOne();
  res.json({ ok: true, moved: n });
}));
export default router;
