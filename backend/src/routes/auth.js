import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { get, run, transaction } from '../db.js';
import {
  HttpError,
  ah,
  cleanString,
  isValidTimezone,
  normalizeContact,
  nowIso,
} from '../utils.js';
import {
  clearAuthCookie,
  requireAuth,
  setAuthCookie,
  syncTimezone,
} from '../middleware/auth.js';
import {
  createDefaultSettings,
  getSettingsRow,
  serializeSettings,
  serializeUser,
} from '../serializers.js';
import { track } from '../services/analytics.js';
import { createNotification, unreadCount } from '../services/notifications.js';

const router = Router();

function validatePassword(password, label = 'Пароль') {
  if (typeof password !== 'string' || password.length < 6) {
    throw new HttpError(400, `${label} должен содержать не менее 6 символов`);
  }
  if (password.length > 72) {
    throw new HttpError(400, `${label} слишком длинный (максимум 72 символа)`);
  }
  return password;
}

router.post(
  '/register',
  ah(async (req, res) => {
    const { contact: rawContact, password, confirm, timezone } = req.body || {};
    const normalized = normalizeContact(rawContact);
    if (!normalized) {
      throw new HttpError(400, 'Укажите корректный e-mail или телефон');
    }
    validatePassword(password);
    if (confirm !== undefined && password !== confirm) {
      throw new HttpError(400, 'Пароли не совпадают');
    }
    if (get('SELECT id FROM users WHERE contact = ?', normalized.contact)) {
      throw new HttpError(409, 'Аккаунт с таким e-mail или телефоном уже существует');
    }

    const tz = isValidTimezone(timezone) ? timezone : isValidTimezone(req.get('x-timezone')) ? req.get('x-timezone') : 'Europe/Moscow';
    const now = nowIso();
    const hash = await bcrypt.hash(password, 10);

    const userId = transaction(() => {
      const result = run(
        `INSERT INTO users (contact, contact_type, password_hash, role, name, gender, age, goals, onboarded, is_blocked, created_at)
         VALUES (?, ?, ?, 'user', '', 'unspecified', NULL, '[]', 0, 0, ?)`,
        normalized.contact,
        normalized.type,
        hash,
        now,
      );
      const id = Number(result.lastInsertRowid);
      createDefaultSettings(id, tz);
      return id;
    });

    track(userId, 'register', { contactType: normalized.type }, now);
    createNotification({
      userId,
      type: 'system',
      title: 'Добро пожаловать в VitaPulse',
      body: 'Заполните профиль, добавьте первый приём или пройдите короткий опрос — отчёт подскажет темы для разговора с врачом.',
      link: '/onboarding',
      createdAt: now,
    });

    const userRow = get('SELECT * FROM users WHERE id = ?', userId);
    setAuthCookie(res, userRow);
    res.status(201).json({
      user: serializeUser(userRow),
      settings: serializeSettings(getSettingsRow(userId)),
      unread: unreadCount(userId),
    });
  }),
);

router.post(
  '/login',
  ah(async (req, res) => {
    const { contact: rawContact, password, timezone } = req.body || {};
    const normalized = normalizeContact(rawContact);
    if (!normalized || typeof password !== 'string' || !password) {
      throw new HttpError(401, 'Неверный e-mail/телефон или пароль');
    }
    const userRow = get('SELECT * FROM users WHERE contact = ?', normalized.contact);
    if (!userRow) {
      throw new HttpError(401, 'Неверный e-mail/телефон или пароль');
    }
    const ok = await bcrypt.compare(password, userRow.password_hash);
    if (!ok) {
      throw new HttpError(401, 'Неверный e-mail/телефон или пароль');
    }
    if (userRow.is_blocked) {
      throw new HttpError(403, 'Аккаунт заблокирован администратором. Обратитесь в поддержку.');
    }

    const tz = isValidTimezone(timezone) ? timezone : req.get('x-timezone');
    syncTimezone(userRow.id, tz);
    track(userRow.id, 'login', { contactType: userRow.contact_type });
    setAuthCookie(res, userRow);
    res.json({
      user: serializeUser(userRow),
      settings: serializeSettings(getSettingsRow(userRow.id)),
      unread: unreadCount(userRow.id),
    });
  }),
);

router.post(
  '/logout',
  ah(async (req, res) => {
    if (req.user) track(req.user.id, 'logout');
    clearAuthCookie(res);
    res.json({ ok: true });
  }),
);

router.get(
  '/me',
  requireAuth,
  ah(async (req, res) => {
    res.json({
      user: req.user,
      settings: req.settings,
      unread: unreadCount(req.user.id),
    });
  }),
);

export { validatePassword };
export default router;
