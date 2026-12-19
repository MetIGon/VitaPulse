import { Router } from 'express';
import { get, run } from '../db.js';
import { HttpError, ah } from '../utils.js';
import { requireAuth } from '../middleware/auth.js';
import { track } from '../services/analytics.js';

const router = Router();
router.use(requireAuth);

/** Removes a taken mark (undo). */
router.delete(
  '/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, 'Отметка не найдена');
    const log = get('SELECT * FROM intake_logs WHERE id = ? AND user_id = ?', id, req.user.id);
    if (!log) throw new HttpError(404, 'Отметка не найдена');
    run('DELETE FROM intake_logs WHERE id = ? AND user_id = ?', id, req.user.id);
    track(req.user.id, 'mark_removed', {
      intakeId: log.intake_id,
      date: log.date,
      slotTime: log.slot_time,
      backfilled: !!log.backfilled,
    });
    res.json({ ok: true });
  }),
);

export default router;
