import { Router } from 'express';
import { HttpError, ah, getZonedNow, isValidDate } from '../utils.js';
import { requireAuth } from '../middleware/auth.js';
import { buildDayData } from '../services/intakeService.js';

const router = Router();
router.use(requireAuth);

/** Summary for a calendar date: scheduled doses, statuses, progress and overall streak. */
router.get(
  '/',
  ah(async (req, res) => {
    const today = getZonedNow(req.settingsRow.timezone).date;
    const date = req.query.date ? String(req.query.date) : today;
    if (!isValidDate(date)) throw new HttpError(400, 'Некорректная дата');
    res.json(buildDayData(req.user.id, date, req.settingsRow));
  }),
);

export default router;
