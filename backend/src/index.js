import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import multer from 'multer';
import { PROJECT_ROOT, db, initSchema } from './db.js';
import { HttpError } from './utils.js';
import { attachUser } from './middleware/auth.js';
import { seedDatabase } from './seed.js';
import { initPush } from './services/push.js';
import { startScheduler, stopScheduler } from './services/scheduler.js';
import authRouter from './routes/auth.js';
import profileRouter from './routes/profile.js';
import settingsRouter from './routes/settings.js';
import catalogRouter, { catalogAdminRouter } from './routes/catalog.js';
import intakesRouter from './routes/intakes.js';
import marksRouter from './routes/marks.js';
import dayRouter from './routes/day.js';
import notesRouter from './routes/notes.js';
import surveyRouter from './routes/survey.js';
import analysesRouter from './routes/analyses.js';
import notificationsRouter from './routes/notifications.js';
import pushRouter from './routes/push.js';
import adminRouter from './routes/admin.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

if (process.env.CORS_ORIGIN) {
  const origins = process.env.CORS_ORIGIN.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.use(
    cors({
      origin: origins.length === 1 ? origins[0] : origins,
      credentials: true,
    }),
  );
}

app.use(express.json({ limit: '3mb' }));
app.use(cookieParser());

/* ----------------------------- API guards --------------------------------- */
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

/* ------------------------------ Healthcheck ------------------------------ */
app.get('/api/health', (_req, res) => {
  let dbOk = false;
  try {
    db.prepare('SELECT 1 AS ok').get();
    dbOk = true;
  } catch {
    dbOk = false;
  }
  res.status(dbOk ? 200 : 503).json({
    status: dbOk ? 'ok' : 'degraded',
    service: 'vitapulse',
    time: new Date().toISOString(),
    uptime: Math.round(process.uptime()),
  });
});

/* --------------------------------- API --------------------------------- */
app.use('/api', attachUser);

app.use('/api/auth', authRouter);
app.use('/api/profile', profileRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/catalog', catalogRouter);
app.use('/api/admin/catalog', catalogAdminRouter);
app.use('/api/intakes', intakesRouter);
app.use('/api/marks', marksRouter);
app.use('/api/day', dayRouter);
app.use('/api/notes', notesRouter);
app.use('/api/survey', surveyRouter);
app.use('/api/analyses', analysesRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/push', pushRouter);
app.use('/api/admin', adminRouter);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Метод API не найден' });
});

/* --------------------------- Frontend (SPA/PWA) --------------------------- */
const FRONTEND_DIST = process.env.FRONTEND_DIST
  ? path.resolve(process.env.FRONTEND_DIST)
  : path.join(PROJECT_ROOT, 'frontend', 'dist');
const INDEX_HTML = path.join(FRONTEND_DIST, 'index.html');

if (fs.existsSync(INDEX_HTML)) {
  app.use(
    express.static(FRONTEND_DIST, {
      index: false,
      setHeaders(res, filePath) {
        const base = path.basename(filePath);
        if (base === 'sw.js' || base === 'manifest.webmanifest' || base === 'index.html') {
          res.setHeader('Cache-Control', 'no-cache');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );
  app.get('*', (req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(INDEX_HTML);
  });
} else {
  app.get('/', (_req, res) => {
    res
      .status(200)
      .type('html')
      .send(
        '<!doctype html><html lang="ru"><meta charset="utf-8"><title>VitaPulse API</title><body style="font-family:system-ui;padding:32px;background:#F6F9F8;color:#14201C"><h1 style="color:#1F6F5C">VitaPulse API работает</h1><p>Фронтенд ещё не собран. Запустите <code>npm run build</code> в корне проекта или используйте <code>npm run dev</code> и откройте <a href="http://localhost:5173">http://localhost:5173</a>.</p></body></html>',
      );
  });
}

/* ----------------------------- Error handling ----------------------------- */
app.use((err, req, res, _next) => {
  if (res.headersSent) return;

  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Файл больше 10 МБ. Загрузите PDF до 10 МБ.'
        : 'Не удалось загрузить файл. Проверьте, что выбран один PDF-файл.';
    return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: message });
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Некорректный формат запроса' });
  }

  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...(err.details ? { details: err.details } : {}) });
  }

  console.error('[api] Unhandled error:', err);
  return res.status(500).json({ error: 'Внутренняя ошибка сервера. Попробуйте ещё раз.' });
});

/* --------------------------------- Start --------------------------------- */
async function start() {
  initSchema();
  const seeded = await seedDatabase();
  initPush();
  const scheduler = startScheduler(20000);

  const port = Number(process.env.PORT) || 3001;
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`\n  VitaPulse API · http://localhost:${port}`);
    console.log(`  Frontend dist: ${fs.existsSync(INDEX_HTML) ? FRONTEND_DIST : 'not built (use npm run dev)'}`);
    if (seeded === 'demo') {
      const adminContact = process.env.ADMIN_CONTACT || 'admin@vitapulse.app';
      const adminPassword = process.env.ADMIN_PASSWORD || 'Admin123!';
      const demoPassword = process.env.DEMO_PASSWORD || 'Demo1234!';
      console.log('  Demo data seeded:');
      console.log(`    ${adminContact} / ${adminPassword}  (администратор)`);
      console.log(`    anna@vitapulse.app / ${demoPassword}   (демо-пользователь)`);
      console.log(`    mikhail@vitapulse.app / ${demoPassword}`);
      console.log(`    +7 999 123-45-67 / ${demoPassword}     (Елена, вход по телефону)`);
    } else if (seeded === 'admin') {
      console.log('  Admin account seeded (SEED_DEMO=false):');
      console.log(`    ${process.env.ADMIN_CONTACT || 'admin@vitapulse.app'} (пароль из ADMIN_PASSWORD)`);
    }
  });

  const shutdown = () => {
    try {
      stopScheduler();
    } catch {
      /* ignore */
    }
    server.close(() => {
      try {
        db.close();
      } catch {
        /* ignore */
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  void scheduler;
}

start().catch((err) => {
  console.error('Failed to start VitaPulse:', err);
  process.exit(1);
});

export default app;
