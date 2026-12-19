import jwt from 'jsonwebtoken';
import { get, run } from '../db.js';
import { HttpError, isValidTimezone, nowIso } from '../utils.js';
import { getSettingsRow, serializeSettings, serializeUser } from '../serializers.js';

export const JWT_SECRET = process.env.JWT_SECRET || 'vitapulse-dev-secret-change-in-production';
export const COOKIE_NAME = 'vp_token';
const SESSION_DAYS = 30;

function cookieOptions() {
  const crossSite = process.env.CROSS_SITE_COOKIES === 'true';
  const secure =
    crossSite || process.env.COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    sameSite: crossSite ? 'none' : 'lax',
    secure,
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  };
}

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, { expiresIn: `${SESSION_DAYS}d` });
}

export function setAuthCookie(res, user) {
  res.cookie(COOKIE_NAME, signToken(user), cookieOptions());
}

export function clearAuthCookie(res) {
  const { maxAge, ...options } = cookieOptions();
  res.clearCookie(COOKIE_NAME, options);
}

export function syncTimezone(userId, tz) {
  if (!isValidTimezone(tz)) return;
  run('UPDATE user_settings SET timezone = ?, updated_at = ? WHERE user_id = ? AND timezone <> ?', tz, nowIso(), userId, tz);
}

function readToken(req) {
  const cookieToken = req.cookies?.[COOKIE_NAME];
  if (cookieToken) return cookieToken;
  const header = req.get('authorization');
  if (header && header.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

/** Attaches req.user / req.settings when a valid session exists. Never rejects. */
export function attachUser(req, _res, next) {
  try {
    const token = readToken(req);
    if (!token) return next();
    const payload = jwt.verify(token, JWT_SECRET);
    const userId = Number(payload.sub);
    if (!Number.isFinite(userId)) return next();
    const row = get('SELECT * FROM users WHERE id = ?', userId);
    if (!row || row.is_blocked) return next();
    syncTimezone(userId, req.get('x-timezone') || req.body?.timezone);
    const settingsRow = getSettingsRow(userId);
    req.user = serializeUser(row);
    req.settingsRow = settingsRow;
    req.settings = serializeSettings(settingsRow);
    req.timezone = settingsRow.timezone;
    req.today = null; // computed lazily by routes via getZonedNow(req.timezone)
  } catch {
    /* invalid or expired token -> anonymous */
  }
  return next();
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Требуется вход в аккаунт'));
  return next();
}

export function requireAdmin(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Требуется вход в аккаунт'));
  if (req.user.role !== 'admin') return next(new HttpError(403, 'Недостаточно прав'));
  return next();
}
