import { Router } from 'express';
import { ah } from '../utils.js';
import { requireAuth } from '../middleware/auth.js';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notifications.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  ah(async (req, res) => {
    res.json(listNotifications(req.user.id, req.query.limit));
  }),
);

router.patch(
  '/:id/read',
  ah(async (req, res) => {
    const unread = markNotificationRead(req.user.id, Number(req.params.id));
    res.json({ ok: true, unread });
  }),
);

router.post(
  '/read-all',
  ah(async (req, res) => {
    markAllNotificationsRead(req.user.id);
    res.json({ ok: true, unread: 0 });
  }),
);

export default router;
