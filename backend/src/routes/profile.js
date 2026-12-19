import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { get, run } from '../db.js';
import { HttpError, ah, normalizeContact, nowIso } from '../utils.js';
import { requireAuth } from '../middleware/auth.js';
import { serializeUser } from '../serializers.js';
import { track } from '../services/analytics.js';
import { validatePassword } from './auth.js';

const router = Router();
router.use(requireAuth);

const GOALS = ['energy', 'immunity', 'sleep', 'skin', 'bones', 'heart'];
const GENDERS = ['female', 'male', 'unspecified'];

router.get(
  '/',
  ah(async (req, res) => {
    const row = get('SELECT * FROM users WHERE id = ?', req.user.id);
    res.json({ user: serializeUser(row) });
  }),
);

router.patch(
  '/',
  ah(async (req, res) => {
    const body = req.body || {};
    const updates = [];
    const params = [];
    const changed = [];

    if (body.name !== undefined) {
      if (typeof body.name !== 'string' || body.name.trim().length > 120) {
        throw new HttpError(400, 'ФИО не должно быть длиннее 120 символов');
      }
      updates.push('name = ?');
      params.push(body.name.trim());
      changed.push('name');
    }

    if (body.gender !== undefined) {
      if (!GENDERS.includes(body.gender)) throw new HttpError(400, 'Некорректный пол');
      updates.push('gender = ?');
      params.push(body.gender);
      changed.push('gender');
    }

    if (body.age !== undefined) {
      if (body.age === null || body.age === '') {
        updates.push('age = NULL');
        changed.push('age');
      } else {
        const age = Number(body.age);
        if (!Number.isInteger(age) || age < 1 || age > 120) {
          throw new HttpError(400, 'Возраст должен быть числом от 1 до 120');
        }
        updates.push('age = ?');
        params.push(age);
        changed.push('age');
      }
    }

    if (body.goals !== undefined) {
      if (!Array.isArray(body.goals)) throw new HttpError(400, 'Цели должны быть списком');
      const goals = [...new Set(body.goals.filter((g) => GOALS.includes(g)))];
      updates.push('goals = ?');
      params.push(JSON.stringify(goals));
      changed.push('goals');
    }

    if (body.avatar !== undefined) {
      if (body.avatar === null || body.avatar === '') {
        updates.push('avatar = NULL');
        changed.push('avatar');
      } else {
        if (
          typeof body.avatar !== 'string' ||
          !/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=\s]+$/.test(body.avatar) ||
          body.avatar.length > 2_200_000
        ) {
          throw new HttpError(400, 'Аватар должен быть изображением PNG, JPG или WebP до 1,5 МБ');
        }
        updates.push('avatar = ?');
        params.push(body.avatar);
        changed.push('avatar');
      }
    }

    if (body.contact !== undefined) {
      const normalized = normalizeContact(body.contact);
      if (!normalized) throw new HttpError(400, 'Укажите корректный e-mail или телефон');
      const existing = get('SELECT id FROM users WHERE contact = ? AND id <> ?', normalized.contact, req.user.id);
      if (existing) throw new HttpError(409, 'Этот e-mail или телефон уже используется другим аккаунтом');
      updates.push('contact = ?', 'contact_type = ?');
      params.push(normalized.contact, normalized.type);
      changed.push('contact');
    }

    if (body.onboarded !== undefined) {
      updates.push('onboarded = ?');
      params.push(body.onboarded ? 1 : 0);
      changed.push('onboarded');
    }

    if (!updates.length) throw new HttpError(400, 'Нет данных для обновления');

    params.push(req.user.id);
    run(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, ...params);
    track(req.user.id, 'profile_updated', { fields: changed });
    const row = get('SELECT * FROM users WHERE id = ?', req.user.id);
    res.json({ user: serializeUser(row) });
  }),
);

router.post(
  '/password',
  ah(async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || !currentPassword) {
      throw new HttpError(400, 'Укажите текущий пароль');
    }
    validatePassword(newPassword, 'Новый пароль');
    const row = get('SELECT * FROM users WHERE id = ?', req.user.id);
    const ok = await bcrypt.compare(currentPassword, row.password_hash);
    if (!ok) throw new HttpError(400, 'Текущий пароль указан неверно');
    const same = await bcrypt.compare(newPassword, row.password_hash);
    if (same) throw new HttpError(400, 'Новый пароль должен отличаться от текущего');
    const hash = await bcrypt.hash(newPassword, 10);
    run('UPDATE users SET password_hash = ? WHERE id = ?', hash, req.user.id);
    track(req.user.id, 'password_changed');
    res.json({ ok: true });
  }),
);

export default router;
