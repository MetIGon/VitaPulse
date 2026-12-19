import { Router } from 'express';
import { all, get, run } from '../db.js';
import { HttpError, ah, nowIso } from '../utils.js';
import { requireAuth } from '../middleware/auth.js';
import { track } from '../services/analytics.js';
import { createNotification } from '../services/notifications.js';
import {
  buildPushPayload,
  getVapidPublicKey,
  initPush,
  sendPushToUser,
} from '../services/push.js';

const router = Router();

router.get(
  '/public-key',
  ah(async (_req, res) => {
    res.json({ publicKey: getVapidPublicKey() });
  }),
);

router.get(
  '/status',
  requireAuth,
  ah(async (req, res) => {
    const count = get('SELECT COUNT(*) AS count FROM push_subscriptions WHERE user_id = ?', req.user.id).count;
    res.json({ subscribed: count > 0, count });
  }),
);

router.post(
  '/subscribe',
  requireAuth,
  ah(async (req, res) => {
    const { endpoint, keys, expirationTime } = req.body || {};
    if (typeof endpoint !== 'string' || !/^https?:\/\//.test(endpoint) || endpoint.length > 2048) {
      throw new HttpError(400, 'Некорректная push-подписка: endpoint');
    }
    if (
      !keys ||
      typeof keys.p256dh !== 'string' ||
      typeof keys.auth !== 'string' ||
      keys.p256dh.length > 512 ||
      keys.auth.length > 512
    ) {
      throw new HttpError(400, 'Некорректная push-подписка: ключи шифрования');
    }
    const exp = Number.isFinite(Number(expirationTime)) ? Number(expirationTime) : null;
    const userAgent = String(req.get('user-agent') || '').slice(0, 300);
    const now = nowIso();

    const existing = get('SELECT id FROM push_subscriptions WHERE endpoint = ?', endpoint);
    if (existing) {
      run(
        `UPDATE push_subscriptions
         SET user_id = ?, p256dh = ?, auth = ?, expiration_time = ?, user_agent = ?, created_at = ?
         WHERE id = ?`,
        req.user.id,
        keys.p256dh,
        keys.auth,
        exp,
        userAgent,
        now,
        existing.id,
      );
    } else {
      run(
        `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, expiration_time, user_agent, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        req.user.id,
        endpoint,
        keys.p256dh,
        keys.auth,
        exp,
        userAgent,
        now,
      );
    }

    track(req.user.id, 'push_subscribed');
    const count = all('SELECT id FROM push_subscriptions WHERE user_id = ?', req.user.id).length;
    res.status(201).json({ ok: true, count });
  }),
);

router.post(
  '/unsubscribe',
  requireAuth,
  ah(async (req, res) => {
    const { endpoint } = req.body || {};
    if (typeof endpoint !== 'string' || !endpoint) {
      throw new HttpError(400, 'Не указан endpoint подписки');
    }
    run('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', endpoint, req.user.id);
    track(req.user.id, 'push_unsubscribed');
    res.json({ ok: true });
  }),
);

/** Sends a test notification both in-app and via Web Push to all user's subscriptions. */
router.post(
  '/test',
  requireAuth,
  ah(async (req, res) => {
    initPush();
    const createdAt = nowIso();
    const notification = createNotification({
      userId: req.user.id,
      type: 'system',
      title: 'Тестовое уведомление VitaPulse',
      body: 'Всё работает: здесь появятся напоминания о приёмах и важные события.',
      link: '/settings',
      createdAt,
    });
    const push = await sendPushToUser(req.user.id, buildPushPayload(notification));
    res.json({ ok: true, push, notificationId: notification?.id || null });
  }),
);

export default router;
