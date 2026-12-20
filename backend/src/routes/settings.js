import { Router } from 'express';
import { run } from '../db.js';
import { HttpError, ah, isValidTime, isValidTimezone, nowIso } from '../utils.js';
import { requireAuth } from '../middleware/auth.js';
import { getSettingsRow, serializeSettings } from '../serializers.js';
import { track } from '../services/analytics.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  ah(async (req, res) => {
    res.json({ settings: serializeSettings(getSettingsRow(req.user.id)) });
  }),
);

router.patch(
  '/',
  ah(async (req, res) => {
    const body = req.body || {};
    const updates = [];
    const params = [];
    const changed = [];

    if (body.defaultReminderTime !== undefined) {
      if (!isValidTime(body.defaultReminderTime)) {
        throw new HttpError(400, 'Укажите время напоминаний в формате ЧЧ:ММ');
      }
      updates.push('default_reminder_time = ?');
      params.push(body.defaultReminderTime);
      changed.push('defaultReminderTime');
    }

    if (body.repeatMissed !== undefined) {
      updates.push('repeat_missed = ?');
      params.push(body.repeatMissed ? 1 : 0);
      changed.push('repeatMissed');
    }

    if (body.repeatDelayMin !== undefined) {
      const delay = Number(body.repeatDelayMin);
      if (!Number.isInteger(delay) || delay < 5 || delay > 180) {
        throw new HttpError(400, 'Интервал повтора должен быть от 5 до 180 минут');
      }
      updates.push('repeat_delay_min = ?');
      params.push(delay);
      changed.push('repeatDelayMin');
    }

    if (body.quietStart !== undefined || body.quietEnd !== undefined) {
      const { quietStart, quietEnd } = body;
      const bothEmpty = (quietStart === null || quietStart === '') && (quietEnd === null || quietEnd === '');
      if (bothEmpty) {
        updates.push('quiet_start = NULL', 'quiet_end = NULL');
        changed.push('quiet');
      } else {
        if (!isValidTime(quietStart) || !isValidTime(quietEnd)) {
          throw new HttpError(400, 'Укажите начало и окончание тихих часов в формате ЧЧ:ММ');
        }
        if (quietStart === quietEnd) {
          throw new HttpError(400, 'Начало и окончание тихих часов не должны совпадать');
        }
        updates.push('quiet_start = ?', 'quiet_end = ?');
        params.push(quietStart, quietEnd);
        changed.push('quiet');
      }
    }

    if (body.theme !== undefined) {
      if (!['light', 'dark'].includes(body.theme)) {
        throw new HttpError(400, 'Тема может быть светлой или тёмной');
      }
      updates.push('theme = ?');
      params.push(body.theme);
      changed.push('theme');
    }

    if (body.language !== undefined) {
      if (body.language !== 'ru') throw new HttpError(400, 'В MVP доступен только русский язык');
      updates.push('language = ?');
      params.push('ru');
    }

    if (body.timezone !== undefined) {
      if (!isValidTimezone(body.timezone)) throw new HttpError(400, 'Некорректный часовой пояс');
      updates.push('timezone = ?');
      params.push(body.timezone);
      changed.push('timezone');
    }

    if (!updates.length) throw new HttpError(400, 'Нет данных для обновления');

    updates.push('updated_at = ?');
    params.push(nowIso(), req.user.id);
    run(`UPDATE user_settings SET ${updates.join(', ')} WHERE user_id = ?`, ...params);
    track(req.user.id, 'settings_updated', { fields: changed });
    res.json({ settings: serializeSettings(getSettingsRow(req.user.id)) });
  }),
);

export default router;
