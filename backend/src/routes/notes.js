import { Router } from 'express';
import { all, get, run } from '../db.js';
import { HttpError, ah, getZonedNow, isValidDate, nowIso } from '../utils.js';
import { requireAuth } from '../middleware/auth.js';
import { getOwnedIntake } from '../services/intakeService.js';
import { track } from '../services/analytics.js';

const router = Router();
router.use(requireAuth);

function serializeNote(row) {
  return {
    id: row.id,
    intakeId: row.intake_id ?? null,
    intakeName: row.intake_name ?? null,
    date: row.date,
    text: row.text,
    authorName: row.author_name || row.author_contact || 'Пользователь',
    authorContact: row.author_contact || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function loadNote(userId, id) {
  const row = get(
    `SELECT n.*, i.name AS intake_name, u.name AS author_name, u.contact AS author_contact
     FROM notes n
     LEFT JOIN intakes i ON i.id = n.intake_id
     JOIN users u ON u.id = n.user_id
     WHERE n.id = ? AND n.user_id = ?`,
    id,
    userId,
  );
  return row ? serializeNote(row) : null;
}

function validateText(raw) {
  if (typeof raw !== 'string') throw new HttpError(400, 'Введите текст заметки');
  const text = raw.trim();
  if (!text) throw new HttpError(400, 'Введите текст заметки');
  if (text.length > 1000) throw new HttpError(400, 'Заметка не должна быть длиннее 1000 символов');
  return text;
}

/** List notes filtered by day and/or intake. */
router.get(
  '/',
  ah(async (req, res) => {
    const userId = req.user.id;
    const where = ['n.user_id = ?'];
    const params = [userId];

    if (req.query.date !== undefined && req.query.date !== '') {
      const date = String(req.query.date);
      if (!isValidDate(date)) throw new HttpError(400, 'Некорректная дата заметки');
      where.push('n.date = ?');
      params.push(date);
    }
    if (req.query.intakeId !== undefined && req.query.intakeId !== '') {
      const intakeRow = getOwnedIntake(userId, req.query.intakeId);
      if (!intakeRow) throw new HttpError(404, 'Приём не найден');
      where.push('n.intake_id = ?');
      params.push(intakeRow.id);
    }

    const rows = all(
      `SELECT n.*, i.name AS intake_name, u.name AS author_name, u.contact AS author_contact
       FROM notes n
       LEFT JOIN intakes i ON i.id = n.intake_id
       JOIN users u ON u.id = n.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY n.date DESC, n.created_at DESC, n.id DESC`,
      ...params,
    );
    res.json({ items: rows.map(serializeNote) });
  }),
);

router.post(
  '/',
  ah(async (req, res) => {
    const userId = req.user.id;
    const { intakeId, date, text: rawText } = req.body || {};
    const text = validateText(rawText);
    const today = getZonedNow(req.settingsRow.timezone).date;
    const noteDate = date === undefined || date === '' ? today : date;
    if (!isValidDate(noteDate)) throw new HttpError(400, 'Некорректная дата заметки');
    if (noteDate > today) throw new HttpError(400, 'Заметка не может быть на будущую дату');

    let linkedIntakeId = null;
    let intakeName = null;
    if (intakeId !== undefined && intakeId !== null && intakeId !== '') {
      const intakeRow = getOwnedIntake(userId, intakeId);
      if (!intakeRow) throw new HttpError(404, 'Приём не найден');
      linkedIntakeId = intakeRow.id;
      intakeName = intakeRow.name;
    }

    const now = nowIso();
    const result = run(
      'INSERT INTO notes (user_id, intake_id, date, text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      userId,
      linkedIntakeId,
      noteDate,
      text,
      now,
      now,
    );
    const id = Number(result.lastInsertRowid);
    track(userId, 'note_added', { noteId: id, intakeId: linkedIntakeId, date: noteDate });
    res.status(201).json({ note: { ...loadNote(userId, id), intakeName } });
  }),
);

router.patch(
  '/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const existing = loadNote(req.user.id, id);
    if (!existing) throw new HttpError(404, 'Заметка не найдена');
    const text = validateText(req.body?.text);
    run('UPDATE notes SET text = ?, updated_at = ? WHERE id = ? AND user_id = ?', text, nowIso(), id, req.user.id);
    res.json({ note: loadNote(req.user.id, id) });
  }),
);

router.delete(
  '/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const existing = loadNote(req.user.id, id);
    if (!existing) throw new HttpError(404, 'Заметка не найдена');
    run('DELETE FROM notes WHERE id = ? AND user_id = ?', id, req.user.id);
    res.json({ ok: true });
  }),
);

export default router;
