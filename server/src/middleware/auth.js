import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User } from '../models/User.js';
import { HttpError, asyncHandler } from './error.js';

export const COOKIE = 'et_session';

const cookieOpts = () => ({
  httpOnly: true,
  secure: config.isProd,
  sameSite: 'strict',
  path: '/',
});

export function setSession(res, user) {
  const token = jwt.sign({ sub: String(user._id), tv: user.tokenVersion }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: `${config.sessionDays}d`,
  });
  res.cookie(COOKIE, token, { ...cookieOpts(), maxAge: config.sessionDays * 86400 * 1000 });
}

export function clearSession(res) {
  res.clearCookie(COOKIE, cookieOpts());
}

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const token = req.cookies?.[COOKIE];
  if (!token) throw new HttpError(401, 'Not authenticated');
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Session expired');
  }
  const user = await User.findById(payload.sub);
  if (!user || user.tokenVersion !== payload.tv || user.disabled) throw new HttpError(401, 'Session expired');
  req.user = user;
  next();
});
export function requireOwner(req, _res, next) {
  if (req.user?.role !== 'owner') return next(new HttpError(403, 'Owner access required'));
  next();
}

// CSRF defence in depth: browsers cannot add custom headers cross-origin without a CORS preflight,
// and this server answers none. Combined with SameSite=Strict cookies.
export function requireXhrHeader(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'XMLHttpRequest') return next(new HttpError(403, 'Missing request header'));
  next();
}
