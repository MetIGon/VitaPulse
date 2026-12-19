import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { all, get, run, UPLOADS_DIR } from '../db.js';
import { HttpError, ah, cleanString, getZonedNow, isValidDate, nowIso } from '../utils.js';
import { requireAuth } from '../middleware/auth.js';
import { serializeAnalysis } from '../serializers.js';
import { track } from '../services/analytics.js';
import { createNotification } from '../services/notifications.js';
import { dispatchPush } from '../services/push.js';

const router = Router();
router.use(requireAuth);

const MAX_PDF_SIZE = 10 * 1024 * 1024; // 10 MB
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_SIZE, files: 1, fields: 10 },
});

function decodeOriginalName(raw) {
  let name = String(raw || 'analysis.pdf');
  if (/[\u00c0-\u00ff]/.test(name)) {
    try {
      const decoded = Buffer.from(name, 'latin1').toString('utf8');
      if (!decoded.includes('\uFFFD')) name = decoded;
    } catch {
      /* keep the raw name */
    }
  }
  name = name.replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_').trim() || 'analysis.pdf';
  return name.slice(0, 200);
}

function ownAnalysis(userId, rawId) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return get('SELECT * FROM analyses WHERE id = ? AND user_id = ?', id, userId) || null;
}

/** Upload a PDF analysis (max 10 MB, PDF only, no OCR). Fields: title, analysisDate, comment, file. */
router.post(
  '/',
  upload.single('file'),
  ah(async (req, res) => {
    const userId = req.user.id;
    const file = req.file;
    try {
      const title = cleanString(req.body?.title, { min: 1, max: 120 });
      if (!title) throw new HttpError(400, 'Укажите название анализа (до 120 символов)');

      const analysisDate = req.body?.analysisDate;
      if (!isValidDate(analysisDate)) throw new HttpError(400, 'Укажите корректную дату анализа');
      const today = getZonedNow(req.settingsRow.timezone).date;
      if (analysisDate > today) throw new HttpError(400, 'Дата анализа не может быть в будущем');

      const commentRaw = req.body?.comment ?? '';
      const comment = cleanString(commentRaw, { max: 500 });
      if (comment === null) throw new HttpError(400, 'Комментарий не должен быть длиннее 500 символов');

      if (!file) throw new HttpError(400, 'Выберите PDF-файл для загрузки');
      if (file.size > MAX_PDF_SIZE) throw new HttpError(413, 'Файл больше 10 МБ. Загрузите PDF до 10 МБ.');
      const signature = file.buffer.subarray(0, 5).toString('latin1');
      const originalName = decodeOriginalName(file.originalname);
      const looksLikePdfName = originalName.toLowerCase().endsWith('.pdf');
      const mimeOk = ['application/pdf', 'application/x-pdf', 'application/octet-stream'].includes(file.mimetype);
      if (signature !== '%PDF-' || !mimeOk || !looksLikePdfName) {
        throw new HttpError(400, 'Можно загрузить только PDF-файл');
      }
      if (file.size === 0) throw new HttpError(400, 'Файл пустой');

      const storedName = `${randomUUID()}.pdf`;
      const absolutePath = path.join(UPLOADS_DIR, storedName);
      fs.writeFileSync(absolutePath, file.buffer);

      let inserted;
      try {
        inserted = run(
          `INSERT INTO analyses (user_id, title, analysis_date, comment, original_name, stored_name, mime, size, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'application/pdf', ?, ?)`,
          userId,
          title,
          analysisDate,
          comment || '',
          originalName,
          storedName,
          file.size,
          nowIso(),
        );
      } catch (err) {
        try {
          fs.unlinkSync(absolutePath);
        } catch {
          /* ignore */
        }
        throw err;
      }

      const id = Number(inserted.lastInsertRowid);
      const row = get('SELECT * FROM analyses WHERE id = ?', id);
      track(userId, 'pdf_uploaded', { analysisId: id, size: file.size, title });

      const notification = createNotification({
        userId,
        type: 'pdf',
        title: 'Анализ загружен',
        body: `«${title}» сохранён в профиле и доступен для просмотра. Распознавание текста не выполняется — вы видите оригинал PDF.`,
        link: `/analyses?open=${id}`,
      });
      dispatchPush(notification);

      res.status(201).json({ item: serializeAnalysis(row) });
    } catch (err) {
      throw err;
    }
  }),
);

/** List PDF analyses with optional search and date filters. */
router.get(
  '/',
  ah(async (req, res) => {
    const userId = req.user.id;
    const where = ['user_id = ?'];
    const params = [userId];

    // SQLite's LOWER() only folds ASCII, so Cyrillic search is matched in JS below.
    const q = String(req.query.q || '').trim().toLowerCase();
    const from = String(req.query.from || '');
    const to = String(req.query.to || '');
    if (from && isValidDate(from)) {
      where.push('analysis_date >= ?');
      params.push(from);
    }
    if (to && isValidDate(to)) {
      where.push('analysis_date <= ?');
      params.push(to);
    }

    let rows = all(
      `SELECT * FROM analyses WHERE ${where.join(' AND ')} ORDER BY analysis_date DESC, created_at DESC, id DESC`,
      ...params,
    );
    if (q) {
      rows = rows.filter(
        (r) =>
          String(r.title || '').toLowerCase().includes(q) ||
          String(r.comment || '').toLowerCase().includes(q) ||
          String(r.original_name || '').toLowerCase().includes(q),
      );
    }
    res.json({ items: rows.map(serializeAnalysis) });
  }),
);

router.get(
  '/:id',
  ah(async (req, res) => {
    const row = ownAnalysis(req.user.id, req.params.id);
    if (!row) throw new HttpError(404, 'Анализ не найден');
    res.json({ item: serializeAnalysis(row) });
  }),
);

/** Streams the PDF inline (or as an attachment with ?download=1). */
router.get(
  '/:id/file',
  ah(async (req, res) => {
    const row = ownAnalysis(req.user.id, req.params.id);
    if (!row) throw new HttpError(404, 'Анализ не найден');
    const absolutePath = path.join(UPLOADS_DIR, row.stored_name);
    if (!fs.existsSync(absolutePath)) throw new HttpError(404, 'Файл не найден на диске');

    const encodedName = encodeURIComponent(row.original_name);
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(fs.statSync(absolutePath).size));
    res.setHeader('Content-Disposition', `${disposition}; filename="analysis.pdf"; filename*=UTF-8''${encodedName}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(absolutePath);
  }),
);

router.delete(
  '/:id',
  ah(async (req, res) => {
    const row = ownAnalysis(req.user.id, req.params.id);
    if (!row) throw new HttpError(404, 'Анализ не найден');
    run('DELETE FROM analyses WHERE id = ? AND user_id = ?', row.id, req.user.id);
    try {
      fs.unlinkSync(path.join(UPLOADS_DIR, row.stored_name));
    } catch (err) {
      if (err.code !== 'ENOENT') console.warn('[analyses] could not remove file:', err.message);
    }
    track(req.user.id, 'pdf_deleted', { analysisId: row.id });
    res.json({ ok: true });
  }),
);

export default router;
