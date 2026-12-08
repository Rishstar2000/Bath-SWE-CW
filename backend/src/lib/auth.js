import jwt from 'jsonwebtoken';
import { HttpError } from './http.js';
import { one } from '../db/index.js';

function secret() {
  const s = process.env.JWT_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET is required in production');
  return 'scran-dev-only-secret';
}

export function signToken(user) {
  return jwt.sign({ sub: user.id, email: user.email }, secret(), { expiresIn: '7d' });
}

export async function requireAuth(req, _res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new HttpError(401, 'Log in to continue'));
  let payload;
  try {
    payload = jwt.verify(token, secret());
  } catch {
    return next(new HttpError(401, 'Your session has expired. Log in again.'));
  }
  try {
    // A valid token for an account that no longer exists (deleted, or a preview database
    // that restarted) must log the person out, not fail later with a 500.
    const user = await one('SELECT id FROM users WHERE id = $1', [payload.sub]);
    if (!user) return next(new HttpError(401, 'Your session has expired. Log in again.'));
    req.userId = payload.sub;
    next();
  } catch (err) {
    next(err);
  }
}
