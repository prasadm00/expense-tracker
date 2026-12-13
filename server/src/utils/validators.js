import mongoose from 'mongoose';
import { z } from 'zod';
import { HttpError } from '../middleware/error.js';
export const moneySchema = (max = 1e12, { allowZero = false } = {}) => {
  const base = z.coerce.number();
  return (allowZero ? base.min(0) : base.positive()).max(max).transform((n) => Math.round(n * 100) / 100);
};
export const dateField = (minYear = 1950) =>
  z.coerce.date().refine((d) => d.getUTCFullYear() >= minYear && d.getUTCFullYear() < 2100, 'Invalid date');
export const optionalDate = z.union([
  z.literal('').transform(() => undefined),
  z.null().transform(() => undefined),
  dateField(),
]).optional();
export const monthStr = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be YYYY-MM');
export const dayStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');
export const oidParam = (value) => {
  if (!mongoose.isValidObjectId(value)) throw new HttpError(404, 'Not found');
  return value;
};
export const oid = (id) => new mongoose.Types.ObjectId(String(id));
