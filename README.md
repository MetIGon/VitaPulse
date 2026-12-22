# VitaPulse

**VitaPulse** — PWA-трекер витаминов, минералов, добавок и лекарств: расписание приёмов, спокойные напоминания (Web Push), отметки и серия, дневник самочувствия, базовый отчёт-подсказка по опросу, PDF-анализы и админ-панель с продуктовой аналитикой.

> VitaPulse — дневник приёма и помощник в подготовке к разговору с врачом. Сервис **не ставит диагнозы, не подбирает дозы и не назначает лечение**.

Проект сделан по `TZ.txt` и брендбуку (`brandbook.txt`): React + Vite + TypeScript + Tailwind CSS на фронтенде, Node.js + Express + SQLite на бэкенде, один сервис для деплоя на Railway (Docker).

---

## Возможности

- **Аккаунт**: регистрация и вход по e-mail **или** телефону + пароль, показать/скрыть пароль, понятные ошибки, выход. Сессия — JWT в `httpOnly`-cookie на 30 дней (также поддерживается `Authorization: Bearer`). Открытая саморегистрация → онбординг (имя, пол, возраст, цели).
- **Приёмы**: CRUD — название, тип (`витамин` / `минерал` / `добавка` / `лекарство`), доза, кратность 1–6, время(а), дни недели, даты курса, флаг «по назначению врача», цвет и иконка. Карточка приёма с историей за 30 дней, серией и статистикой, поиск и фильтры.
- **Отметки**: отметка приёма на сегодня и **задним числом** (с пометкой «задним числом»), снятие отметки, прогресс дня и серия (streak). Пропуск фиксируется после задержки повтора; дни без приёмов серию не сбрасывают. Отметить слот, время которого сегодня ещё не наступило, нельзя — кнопка заблокирована до наступления времени.
- **Заметки о самочувствии**: привязаны к дате или к приёму, автор и время, редактирование и удаление.
- **Опрос**: 6 вопросов → базовый отчёт-подсказка (темы для разговора с врачом, без доз и назначений). Хранится в профиле, можно перепройти; данные профиля (имя, пол, возраст, цели) подставляются в отчёт автоматически.
- **PDF-анализы**: загрузка PDF до 10 МБ (проверка типа, расширения и сигнатуры `%PDF-`), встроенный вьювер, удаление, поиск и фильтр по дате. OCR не выполняется — показывается оригинал.
- **Уведомления**: напоминания о времени приёма, повтор при пропуске, приближение конца курса и завершение курса, готовый отчёт, загрузка PDF; in-app колокольчик и Web Push через Service Worker (даже при закрытой вкладке).
- **Настройки**: время служебных напоминаний, повтор о пропуске (5–180 мин), «не беспокоить» (тихие часы), тема (светлая/тёмная, по умолчанию светлая), язык RU, управление push-подпиской и тестовое уведомление.
- **Профиль**: ФИО, пол, возраст, цели, аватар (PNG/JPG/WebP до 1,5 МБ), контакт, смена пароля, просмотр последнего отчёта.
- **Админ-панель**: создание/блокировка пользователей, роли, справочник категорий (витамины / минералы / добавки), агрегированная аналитика (KPI, воронка, retention, активность за 14 дней, последние события), выгрузка CSV (`users`, `intakes`, `logs`, `events`, `analyses`).
- **PWA**: манифест, иконки, Service Worker (офлайн-оболочка и кэш прочитанных данных/PDF), установка на домашний экран, адаптив: на ПК — боковая навигация и две колонки (список + детали), на смартфоне — нижняя таб-навигация и одна колонка.
- **Событийная аналитика на бэкенде**: `register`, `login`, `logout`, `intake_added`, `intake_taken`, `intake_missed`, `mark_removed`, `survey_completed`, `pdf_uploaded`, `pdf_deleted`, `push_subscribed`, `note_added`, `profile_updated`, `password_changed`, `settings_updated`, админ-события и др.

---

## Стек

| Слой | Технологии |
| --- | --- |
| Фронтенд | React 18, React Router 6, TypeScript, Vite 5, Tailwind CSS 3, lucide-react, self-hosted Manrope + Inter (`@fontsource-variable`), кастомный Service Worker |
| Бэкенд | Node.js ≥ 22.5 (проверено на Node 24), Express 4, встроенный `node:sqlite` (`DatabaseSync`), `bcryptjs`, `jsonwebtoken`, `cookie-parser`, `multer`, `web-push`, `pdfkit` (демо-PDF) |
| PWA | `manifest.webmanifest`, `public/sw.js` (кэши `vp-shell-v1`, `vp-api-v1`, `vp-assets-v1`, `vp-pdfs-v1`), Web Push API |
| Деплой | Один сервис: Docker (multi-stage `node:24-slim`) → Railway, Volume `/data` |

---

## Структура проекта

```
VitaPulse/
├── package.json                  # npm workspaces: frontend + backend, общие скрипты
├── package-lock.json
├── Dockerfile                    # сборка фронтенда + production-образ бэкенда
├── railway.json                  # railway-конфиг (DOCKERFILE, startCommand, healthcheck)
├── .github/workflows/pages.yml   # сборка фронтенда и деплой на GitHub Pages
├── .dockerignore / .gitignore
├── tz.txt / brandbook.txt        # исходные требования и брендбук
├── QA-CHECKLIST.md               # чеклист проверки и результаты QA-прогона
├── backend/
│   ├── package.json
│   ├── assets/
│   │   └── DejaVuSans.ttf        # шрифт для генерации демо-PDF
│   ├── data/                     # runtime-данные (в .gitignore): SQLite, uploads/, vapid.json
│   ├── scripts/
│   │   └── smoke-test.mjs        # 65 API-проверок против живого сервера
│   └── src/
│       ├── index.js              # Express: API, раздача frontend/dist, старт планировщика
│       ├── db.js                 # SQLite (node:sqlite), схема, транзакции
│       ├── seed.js               # сид при первом запуске пустой БД (демо или только админ)
│       ├── serializers.js / utils.js
│       ├── middleware/auth.js    # JWT-cookie, attachUser, requireAuth, requireAdmin
│       ├── routes/               # auth, profile, settings, catalog, intakes, marks, day,
│       │                         # notes, survey, analyses, notifications, push, admin
│       └── services/             # analytics, intakeService (расписание, streak),
│                                 # notifications, push (VAPID/Web Push), report, scheduler
└── frontend/
    ├── package.json
    ├── vite.config.ts            # dev-сервер 5173, прокси /api, base из VITE_BASE (Pages)
    ├── tailwind.config.js / postcss.config.js
    ├── public/
    │   ├── manifest.webmanifest
    │   ├── sw.js                 # Service Worker: precache, network-first для API, кэш PDF, push
    │   ├── favicon.svg / icons/
    └── src/
        ├── main.tsx / App.tsx / index.css / types.ts
        ├── components/           # Layout, Modal, ConfirmDialog, IntakeForm, NotesPanel,
        │                         # NotificationsPanel, ProgressRing, TypeBadge, Logo, ...
        ├── context/              # AuthContext, ThemeContext, ToastContext
        ├── lib/                  # api.ts, constants.ts, date.ts, push.ts, utils.ts
        └── pages/                # Auth, Onboarding, Home, Intakes, IntakeDetail,
                                  # Survey, Analyses, Profile, Settings, Admin, NotFound
```

---

## Требования

- **Node.js ≥ 22.5** (используется встроенный модуль `node:sqlite`; нативный `better-sqlite3` не нужен). Рекомендуется **Node 24 LTS**.
- **npm ≥ 10** (идёт в комплекте с Node 24).

Проверить версию:

```bash
node -v
npm -v
```

---

## Быстрый старт (локально)

```bash
npm install
```

### Режим разработки

```bash
npm run dev
```

Поднимутся два процесса (`concurrently`):

- **API**: `http://localhost:3001` (Node `--watch`) — автоматически создаёт БД, схему и демо-данные при первом запуске;
- **Фронтенд**: `http://localhost:5173` (Vite) — запросы `/api` проксируются на `http://localhost:3001`.

Откройте **http://localhost:5173**.

Можно запускать по отдельности:

```bash
npm run dev:backend    # только API (http://localhost:3001)
npm run dev:frontend   # только Vite (http://localhost:5173)
```

### Production-сборка и запуск одним сервером

```bash
npm run build          # tsc -b && vite build → frontend/dist
npm start              # node backend/src/index.js → http://localhost:3001 (API + собранный фронтенд)
```

Или одной командой:

```bash
npm run preview        # npm run build && npm start
```

После сборки Express раздаёт `frontend/dist` (SPA-fallback на `index.html`), поэтому приложение, API, Service Worker и манифест доступны с одного origin `http://localhost:3001`.

> Service Worker и Web Push работают на `http://localhost` (браузеры считают его «безопасным»). На других адресах нужен HTTPS.

### Скрипты (корень)

| Команда | Что делает |
| --- | --- |
| `npm run dev` | API (3001) + Vite dev-сервер (5173) одновременно |
| `npm run dev:backend` | только API с автоперезапуском (`node --watch`) |
| `npm run dev:frontend` | только Vite |
| `npm run build` | типизация и сборка фронтенда в `frontend/dist` |
| `npm start` | production-запуск Express (API + `frontend/dist`) |
| `npm run preview` | `build` + `start` |
| `npm run test:api` | smoke-тест API (65 проверок) против запущенного сервера |

---

## Демо-данные и демо-аккаунты

При первом запуске на **пустой** БД (`seedDatabase()`) создаются демо-данные:

- 4 пользователя (администратор + 3 пользователя), справочник из 12 категорий;
- **Анна Смирнова** (`anna@vitapulse.app`): 7 приёмов — Витамин D3, Магний цитрат, Омега-3, Железо (пн/ср/пт), Левотироксин (по назначению врача), Витамин C (2 раза в день), Цинк (курс с ограничением по дате); история за 30 дней с пропусками, заметки о самочувствии, 1 пройденный опрос с отчётом, 2 PDF-анализа (заглушки), уведомления;
- **Михаил Орлов** (`mikhail@vitapulse.app`): 3 приёма и своя история;
- **Елена Ковалёва** (вход по телефону `+7 999 123-45-67`): 2 приёма и история.

| Роль | Контакт для входа | Пароль | Кто это |
| --- | --- | --- | --- |
| Администратор | `admin@vitapulse.app` | `Admin123!` | Админ-панель, аналитика, CSV, пользователи, справочник |
| Пользователь | `anna@vitapulse.app` | `Demo1234!` | Анна Смирнова — основной демо-профиль |
| Пользователь | `mikhail@vitapulse.app` | `Demo1234!` | Михаил Орлов |
| Пользователь | `+7 999 123-45-67` | `Demo1234!` | Елена Ковалёва (вход по телефону) |

На странице `/auth` эти же аккаунты доступны кнопками «Демо-доступ» (Анна и Администратор).

**Сид выполняется только когда таблица `users` пуста**, поэтому перезапуски сервера не перезаписывают ваши изменения.

### Сбросить демо-данные

Остановите сервер, удалите файлы БД и загруженные PDF (ключи VAPID можно оставить) и запустите сервер снова — демо-данные создадутся заново.

PowerShell:

```powershell
Remove-Item backend/data/vitapulse.sqlite, backend/data/vitapulse.sqlite-shm, backend/data/vitapulse.sqlite-wal -ErrorAction SilentlyContinue
Remove-Item backend/data/uploads/* -ErrorAction SilentlyContinue
npm start
```

Bash / macOS / Linux:

```bash
rm -f backend/data/vitapulse.sqlite backend/data/vitapulse.sqlite-shm backend/data/vitapulse.sqlite-wal
rm -f backend/data/uploads/*
npm start
```

---

## Переменные окружения

Все переменные необязательны для локального запуска — значения по умолчанию подходят для разработки.

| Переменная | По умолчанию | Назначение |
| --- | --- | --- |
| `PORT` | `3001` (в Dockerfile — `3000`) | Порт HTTP-сервера (API + фронтенд) |
| `NODE_ENV` | — | `production` включает `Secure`-cookie; в Dockerfile задано `production` |
| `DATA_DIR` | `backend/data` | Каталог данных: SQLite, `uploads/`, `vapid.json`. В Docker — `/data` |
| `DATABASE_PATH` | `$DATA_DIR/vitapulse.sqlite` | Путь к файлу SQLite (переопределяет `DATA_DIR` для БД) |
| `FRONTEND_DIST` | `frontend/dist` | Каталог собранного фронтенда для раздачи |
| `JWT_SECRET` | dev-секрет | Секрет подписи JWT. **Обязательно задайте свой в production** |
| `COOKIE_SECURE` | — | `true` — принудительно ставить cookie с флагом `Secure` |
| `CORS_ORIGIN` | — | Список origin через запятую для CORS с учётными данными (нужен только при раздельном хостинге фронта и API) |
| `CROSS_SITE_COOKIES` | — | `true` → cookie `SameSite=None; Secure` (для cross-site сценария вместе с `CORS_ORIGIN`) |
| `VAPID_PUBLIC_KEY` | автогенерация | Публичный ключ Web Push (если не задан — создаётся и сохраняется в `$DATA_DIR/vapid.json`) |
| `VAPID_PRIVATE_KEY` | автогенерация | Приватный ключ Web Push |
| `VAPID_SUBJECT` | `mailto:hello@vitapulse.app` | Контакт владельца VAPID (e-mail или URL) |
| `SEED_DEMO` | `true` | `false` — при первом запуске на пустой БД создать только справочник и администратора (без демо-пользователей, PDF и истории) |
| `ADMIN_CONTACT` | `admin@vitapulse.app` | E-mail или телефон администратора, создаваемого сидом |
| `ADMIN_PASSWORD` | `Admin123!` | Пароль администратора при первичном сиде |
| `DEMO_PASSWORD` | `Demo1234!` | Пароль демо-аккаунтов при первичном сиде (`SEED_DEMO=true`) |

> Переменные сида (`SEED_DEMO`, `ADMIN_CONTACT`, `ADMIN_PASSWORD`, `DEMO_PASSWORD`) действуют только при создании пустой БД. Чтобы применить их к уже развёрнутому сервису, удалите файлы БД в `DATA_DIR` (см. «Сбросить демо-данные») и перезапустите сервис.

Пример локального запуска с production-режимом:

```bash
# PowerShell
$env:JWT_SECRET = "длинная-случайная-строка"; $env:NODE_ENV = "production"; npm start
```

```bash
# bash
JWT_SECRET="длинная-случайная-строка" NODE_ENV=production npm start
```

> При `NODE_ENV=production` cookie получает флаг `Secure`, поэтому вход по `http://` с другого хоста (не `localhost`) работать не будет — это ожидаемо: в production нужен HTTPS. Локально `http://localhost` браузеры считают защищённым контекстом.

---

## Web Push и Service Worker

1. При старте сервер инициализирует VAPID: берёт ключи из `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` или читает/генерирует `$DATA_DIR/vapid.json`.
2. Фронтенд регистрирует `public/sw.js` после загрузки приложения.
3. В «Настройках» пользователь нажимает «Включить уведомления» → браузер запрашивает разрешение → push-подписка отправляется на `POST /api/push/subscribe` и сохраняется в `push_subscriptions`.
4. Планировщик на бэкенде (`scheduler.js`, запуск каждые 20 секунд + первый проход через 4 секунды) проверяет расписание в часовом поясе пользователя (браузер передаёт `X-Timezone`, бэкенд сохраняет его в `user_settings.timezone`):
   - напоминание о приёме в назначенное время;
   - повтор о пропуске через `repeat_delay_min` минут (по умолчанию 45, настраивается 5–180) с событием `intake_missed`;
   - приближается конец курса (за 1–3 дня) и курс завершён (в день окончания) — после времени `default_reminder_time`;
   - тихие часы («не беспокоить») подавляют push;
   - дубли исключаются ключом `dedup_key` в таблице `notifications`.
5. `sw.js` показывает push-уведомление и по клику открывает нужный раздел приложения. В приложении все уведомления также видны в панели колокольчика.

**Особенности браузеров:**

- нужен HTTPS (или `localhost`);
- если уведомления запрещены в настройках сайта/браузера, страница настроек покажет предупреждение с инструкцией;
- на iPhone push работают в Safari 16.4+, если предварительно добавить VitaPulse на экран «Домой»;
- in-app уведомления работают всегда, даже если push-разрешение не выдано.

---

## Проверка API (smoke-тест)

Запустите сервер (`npm start` или `npm run dev:backend`), затем в другом терминале:

```bash
npm run test:api
```

Скрипт `backend/scripts/smoke-test.mjs` выполняет **65 проверок** по живым HTTP-запросам: регистрация/вход/смена пароля, онбординг, настройки, справочник, CRUD приёмов и валидации, отметки на сегодня и задним числом, серия, заметки, опрос и отчёт с данными профиля, загрузка/выдача/удаление PDF, уведомления, push-подписка и тестовое уведомление, админ-доступ, пользователи, блокировка, справочник, аналитика и CSV-выгрузки.

- Тест создаёт временных пользователей `smoke+…@vitapulse.test` и `smoke-block+…@vitapulse.test`. Созданные в ходе проверок приёмы, заметка, PDF-анализ, категория справочника, push-подписка и отметки удаляются/снимаются через API, а сессия завершается логаут-тестом. Сами тестовые пользователи и их события аналитики остаются в БД (удалить их можно сбросом демо-данных — см. раздел «Сбросить демо-данные»).
- По умолчанию тест ходит на `http://localhost:3001` и использует демо-админа. Параметры переопределяются переменными окружения:

```bash
API_URL=https://your-app.up.railway.app ADMIN_CONTACT=admin@vitapulse.app ADMIN_PASSWORD=Admin123! npm run test:api
```

```powershell
$env:API_URL = "https://your-app.up.railway.app"; $env:ADMIN_PASSWORD = "…"; npm run test:api
```

---

## Деплой на Railway

Проект рассчитан на **один сервис**: Express отдаёт и API (`/api/*`), и собранный фронтенд (`frontend/dist`), включая Service Worker и манифест.

### Что уже готово в репозитории

- **`Dockerfile`** — multi-stage сборка на `node:24-slim`: устанавливает workspace-зависимости, собирает фронтенд (`npm run build`), затем в runtime-стадию ставит только production-зависимости, копирует `backend` и `frontend/dist`, создаёт `/data/uploads`, объявляет `VOLUME ["/data"]`, `EXPOSE 3000`, `HEALTHCHECK` на `/api/health` и `CMD ["node", "backend/src/index.js"]`.
- **`railway.json`** — билдер `DOCKERFILE`, `startCommand: node backend/src/index.js`, `healthcheckPath: /api/health`, перезапуск при сбое.
- **`.dockerignore`** — исключает `node_modules`, `frontend/dist`, `backend/data`, `.env*`, документацию.

### Шаги

1. **Загрузите код в GitHub** (репозиторий с этим проектом).
2. В [Railway](https://railway.app) создайте проект: **New Project → Deploy from GitHub repo** → выберите репозиторий. Railway сам обнаружит `Dockerfile` и `railway.json`.
3. **Добавьте Volume** для персистентности данных: сервис → вкладка **Volumes** → **Add Volume**, mount path **`/data`**.
   Без volume SQLite-база, загруженные PDF и VAPID-ключи будут теряться при каждом редеплое.
4. **Переменные окружения** (сервис → **Variables**):

   | Переменная | Значение |
   | --- | --- |
   | `JWT_SECRET` | длинная случайная строка (обязательно свой секрет) |
   | `DATA_DIR` | `/data` (уже задано в Dockerfile, можно продублировать) |
   | `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | необязательно; если не заданы — ключи сгенерируются в `/data/vapid.json` и переживут редеплой благодаря volume |
   | `VAPID_SUBJECT` | необязательно, например `mailto:admin@ваш-домен` |
   | `SEED_DEMO` | `false` — если не нужны публичные демо-аккаунты (тогда создаётся только справочник и админ) |
   | `ADMIN_CONTACT` / `ADMIN_PASSWORD` | контакт и пароль администратора для первичного сида (по умолчанию `admin@vitapulse.app` / `Admin123!`) |
   | `DEMO_PASSWORD` | пароль демо-аккаунтов при `SEED_DEMO=true` (по умолчанию `Demo1234!`) |
   | `PORT` | Railway обычно задаёт сам; приложение слушает `process.env.PORT` |

   `NODE_ENV=production` уже задан в Dockerfile. `CORS_ORIGIN` и `CROSS_SITE_COOKIES` нужны только если фронтенд вынесен на отдельный домен (например, GitHub Pages — см. следующий раздел) — в этой схеме один сервис, поэтому не требуются.
5. **Домен и HTTPS**: сервис → **Settings → Networking → Generate Domain** (или свой домен). Railway выдаёт HTTPS-сертификат автоматически — он обязателен для Service Worker, установки PWA и Web Push.
6. **Проверьте здоровье**: `GET https://<ваш-домен>/api/health` → `{"status":"ok","service":"vitapulse",…}`. При первом старте на пустом `/data` автоматически создадутся схема и демо-данные (в логах деплоя будет список демо-аккаунтов).
7. Прогоните smoke-тест против продакшена:

   ```bash
   API_URL=https://<ваш-домен> ADMIN_CONTACT=admin@vitapulse.app ADMIN_PASSWORD=Admin123! npm run test:api
   ```

> **Перед реальной эксплуатацией** задайте собственный `JWT_SECRET`, а для публичного сервиса отключите демо-аккаунты: `SEED_DEMO=false`, `ADMIN_CONTACT=<ваш e-mail>`, `ADMIN_PASSWORD=<надёжный пароль>` (действует только на пустой БД — при необходимости очистите файлы БД в volume и перезапустите сервис). Пользователи регистрируются сами; если демо-аккаунты всё же нужны, смените им пароли сразу после первого входа.

### Ограничения Railway-развёртывания

- SQLite-файл в volume рассчитан на **один инстанс** сервиса. Не масштабируйте сервис горизонтально (несколько реплик) — для этого потребуется перейти на PostgreSQL (см. «Ограничения MVP»).
- Планировщик уведомлений работает внутри процесса; при остановке сервиса push в этот момент не отправляются.

---

## Деплой фронтенда на GitHub Pages

GitHub Pages раздаёт только статику, поэтому фронтенд (`frontend/dist`) публикуется на Pages, а API, SQLite, PDF и Web Push остаются на Railway (раздел выше). Оба адреса работают по HTTPS — это обязательно для Service Worker, установки PWA и Web Push.

| Часть | Где живёт | Пример адреса |
| --- | --- | --- |
| React PWA (`frontend/dist`) | GitHub Pages | `https://<username>.github.io/` |
| API `/api/*`, SQLite, uploads, scheduler, push | Railway | `https://<backend>.up.railway.app` |

### Что уже готово в репозитории

- **`.github/workflows/pages.yml`** — по push в `main` (и вручную через `workflow_dispatch`): `npm ci`, `npm run build` с `VITE_API_URL` и `VITE_BASE` из переменных репозитория, копия `index.html` → `404.html` для глубоких ссылок SPA, `configure-pages` / `upload-pages-artifact` / `deploy-pages`.
- **`VITE_BASE`** (`frontend/vite.config.ts`) — база сборки: `/` по умолчанию (репозиторий `<username>.github.io` или свой домен) или `/<repo>/` для project pages. От базы зависят ссылки в `index.html`, `basename` у `BrowserRouter`, относительные `start_url`/`scope`/иконки манифеста, регистрация SW (`<base>sw.js`, scope `<base>`), precache и fallback в `sw.js`.
- **Service Worker** обслуживает API и на другом origin (Pages + Railway): GET-запросы к `/api/*` кэшируются так же, как при same-origin, и отдаются из кэша при недоступности сети. Кэши API/PDF приватные и очищаются при входе, выходе и `401`.
- **Сид с настройками**: `SEED_DEMO=false` + `ADMIN_CONTACT` / `ADMIN_PASSWORD` создают на пустой БД только справочник и администратора; `DEMO_PASSWORD` задаёт пароль демо-аккаунтов.

### Шаги

1. **Backend на Railway** — выполните шаги из раздела «Деплой на Railway» и получите домен `https://<backend>.up.railway.app`. В **Variables** добавьте:
   - `CORS_ORIGIN` = `https://<username>.github.io` — точный origin фронтенда (схема + хост, без пути и слэша в конце; для project page origin всё равно `https://<username>.github.io`);
   - `CROSS_SITE_COOKIES` = `true` — cookie входа станет `SameSite=None; Secure`;
   - при необходимости — `SEED_DEMO`, `ADMIN_CONTACT`, `ADMIN_PASSWORD`, `DEMO_PASSWORD` (см. «Переменные окружения»).
2. **Имя репозитория**: если репозиторий называется `<username>.github.io`, сайт публикуется в корне `https://<username>.github.io/` — переменная `VITE_BASE` не нужна. Для обычного репозитория (`https://<username>.github.io/<repo>/`) задайте `VITE_BASE=/<repo>/`.
3. **Переменные репозитория**: GitHub → репозиторий → **Settings → Secrets and variables → Actions → Variables**:

   | Variable | Значение |
   | --- | --- |
   | `VITE_API_URL` | `https://<backend>.up.railway.app` — обязательно, только origin (без `/api` и слэша в конце) |
   | `VITE_BASE` | необязательно: `/<repo>/` для project page; `/` или не задавать для `<username>.github.io` |

   Обе переменные вшиваются в бандл на этапе сборки. После их изменения перезапустите workflow: **Actions → Deploy frontend to GitHub Pages → Run workflow**.
4. **GitHub Pages**: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
5. **Запуск**: сделайте push в `main` или нажмите **Run workflow** во вкладке Actions. Workflow `Deploy frontend to GitHub Pages` соберёт и опубликует фронтенд.
6. **Проверка**:
   - сайт открывается и показывает страницу входа VitaPulse;
   - вход работает: в DevTools → Network запросы идут на `<backend>` с `Access-Control-Allow-Origin: https://<username>.github.io` и `Access-Control-Allow-Credentials: true`, в ответе логина есть `Set-Cookie: vp_token=…; SameSite=None; Secure`;
   - перезагрузка на `/settings` или `/intakes/3` не даёт 404 (работает `404.html`);
   - DevTools → Application: Service Worker `sw.js` в статусе activated, scope совпадает с базой (`/` или `/<repo>/`); Manifest читается без ошибок;
   - офлайн: после посещения разделов данные из `/api/*` доступны без сети (кэш `vp-api-v1`).

### Ограничения и нюансы

- **Кросс-сайтовые cookie**: `<username>.github.io` и `*.up.railway.app` — разные сайты, поэтому вход держится на `CROSS_SITE_COOKIES=true`. Safari (ITP), приватные окна и браузеры с жёсткой блокировкой сторонних cookie могут не отправить cookie входа. Надёжное решение — свой домен: фронтенд `app.example.com` (Pages → Custom domain), API `api.example.com` (Railway → Custom Domain). Это один сайт: `CROSS_SITE_COOKIES` не нужен, `CORS_ORIGIN=https://app.example.com`, `VITE_API_URL=https://api.example.com`.
- **Только HTTPS**: API на Railway должен открываться по `https://` (Railway выдаёт сертификат автоматически), иначе браузер заблокирует и cookie, и Service Worker.
- **Push-уведомления**: клик по push открывает ссылки внутри базы (`/<repo>/settings`), Web Push работает с HTTPS-домена Railway, VAPID-ключи хранятся на volume.
- **Полностью same-origin вариант** без Pages: Railway-сервис из раздела выше отдаёт и фронтенд, и API на одном домене — CORS и кросс-сайтовые cookie не нужны.

---

## Обзор API

Все ответы — JSON (кроме выдачи PDF и CSV). Аутентификация — cookie `vp_token` (выставляется `/api/auth/register` и `/api/auth/login`) или заголовок `Authorization: Bearer <token>`. Ошибки: `{ "error": "…" }` (валидация может добавлять `details`). Часовой пояс браузера передаётся заголовком `X-Timezone`.

| Метод | Путь | Доступ | Назначение |
| --- | --- | --- | --- |
| GET | `/api/health` | публично | Healthcheck (`status: ok`) |
| POST | `/api/auth/register` | публично | Регистрация по e-mail или телефону + пароль |
| POST | `/api/auth/login` | публично | Вход, установка cookie |
| POST | `/api/auth/logout` | публично | Выход, очистка cookie |
| GET | `/api/auth/me` | по сессии | Текущий пользователь, настройки, последний отчёт |
| GET / PATCH | `/api/profile` | пользователь | Профиль (имя, пол, возраст, цели, аватар, контакт) |
| POST | `/api/profile/password` | пользователь | Смена пароля (текущий + новый) |
| GET / PATCH | `/api/settings` | пользователь | Настройки: время, повтор, тихие часы, тема, язык, timezone |
| GET | `/api/catalog` | пользователь | Справочник категорий (подсказки) |
| GET | `/api/day` | пользователь | Сводка дня: приёмы, статусы, прогресс, серия |
| GET / POST | `/api/intakes` | пользователь | Список (поиск/фильтры) и создание приёма |
| GET / PATCH / DELETE | `/api/intakes/:id` | пользователь | Карточка (история 30 дней, серия), изменение, удаление |
| POST | `/api/intakes/:id/marks` | пользователь | Отметка приёма (сегодня или задним числом) |
| DELETE | `/api/marks/:id` | пользователь | Снять отметку |
| GET / POST | `/api/notes` | пользователь | Заметки о самочувствии (список/создание) |
| PATCH / DELETE | `/api/notes/:id` | пользователь | Редактировать / удалить заметку |
| GET / POST | `/api/survey` | пользователь | Последний отчёт / пройти опрос и получить отчёт |
| GET / POST | `/api/analyses` | пользователь | Список PDF (поиск, фильтр по дате) / загрузка PDF (multipart, ≤ 10 МБ) |
| GET | `/api/analyses/:id` | пользователь | Метаданные анализа |
| GET | `/api/analyses/:id/file` | пользователь | Файл PDF (`inline`, для встроенного вьювера) |
| DELETE | `/api/analyses/:id` | пользователь | Удалить анализ и файл |
| GET | `/api/notifications` | пользователь | Список уведомлений и счётчик непрочитанных |
| PATCH | `/api/notifications/:id/read` | пользователь | Отметить одно прочитанным |
| POST | `/api/notifications/read-all` | пользователь | Отметить все прочитанными |
| GET | `/api/push/public-key` | пользователь | Публичный VAPID-ключ |
| GET | `/api/push/status` | пользователь | Статус подписки и число устройств |
| POST | `/api/push/subscribe` | пользователь | Сохранить push-подписку |
| POST | `/api/push/unsubscribe` | пользователь | Удалить подписку |
| POST | `/api/push/test` | пользователь | Тестовое уведомление (in-app + push) |
| GET | `/api/admin/overview` | админ | KPI, воронка, retention, активность, последние события |
| GET / POST | `/api/admin/users` | админ | Список пользователей (поиск) / создать пользователя |
| PATCH | `/api/admin/users/:id` | админ | Блокировка/разблокировка, роль |
| GET / POST | `/api/admin/catalog` | админ | Справочник категорий: список / создать |
| PATCH / DELETE | `/api/admin/catalog/:id` | админ | Изменить / удалить категорию |
| GET | `/api/admin/export?type=…` | админ | CSV (`users`, `intakes`, `logs`, `events`, `analyses`), `;`, UTF-8 BOM |

CSV-файлы называются `vitapulse-{users|intakes|intake_logs|analytics_events|analyses}-YYYY-MM-DD.csv`.

### Ключевые правила расчётов

- **Расписание** строится в локальном часовом поясе пользователя (`Intl` + `X-Timezone`): учитываются дни недели, кратность, времена приёмов и даты курса.
- **Отметка на будущее время**: для сегодняшней даты слот с временем позже текущего момента отклоняется (`400 «Время этого приёма ещё не наступило»`) и заблокирован в интерфейсе.
- **Изменение расписания**: при изменении времён, дней недели или дат курса отметки на сегодня и будущие даты, не попадающие в новое расписание, удаляются, чтобы история и статистика не содержали осиротевших слотов.
- **Пропуск**: слот считается пропущенным, если он не отмечен в течение `slot_time + repeat_delay_min` (по умолчанию 45 минут) и у приёма включены напоминания и повтор при пропуске; тогда планировщик создаёт уведомление и событие `intake_missed`. Первичное напоминание отправляется в окне `[slot_time, slot_time + repeat_delay_min)`.
- **Тихие часы**: `quietStart` и `quietEnd` не могут совпадать (`400`); push в тихие часы подавляются, in-app уведомления при этом сохраняются.
- **Задним числом**: отметка прошедшей даты сохраняется с `backfilled = 1` и отображается с пометкой «задним числом» / «Отмечено в …».
- **Серия (streak)**: считаются дни подряд, когда отмечены все запланированные приёмы; дни без приёмов нейтральны, а текущий незавершённый день не сбрасывает серию.
- **Отчёт по опросу**: генерируется на правилах (`services/report.js`) по 6 ответам и данным профиля; формулировки — «темы для разговора с врачом», без доз, диагнозов и схем лечения; темы безопасности (беременность, хронические заболевания, принимаемые препараты и т. п.) имеют приоритет. При перепрохождении опроса цели профиля синхронизируются с выбранными ответами.

---

## Безопасность

- Пароли хранятся только как bcrypt-хэши (`bcryptjs`).
- JWT подписывается `JWT_SECRET`, живёт 30 дней, передаётся в `httpOnly`-cookie (`SameSite=Lax`, в production — `Secure`); при cross-site сценарии — `SameSite=None; Secure`.
- Заблокированный пользователь не может войти; его сессия перестаёт действовать (проверка при каждом запросе).
- Все пользовательские данные (приёмы, отметки, заметки, опросы, анализы, уведомления, подписки) изолированы по `user_id`; админ-маршруты защищены `requireAdmin`.
- PDF: принимается только один файл ≤ 10 МБ, проверяются MIME `application/pdf`, расширение `.pdf` и сигнатура `%PDF-`; файлы хранятся под UUID-именами и выдаются только владельцу (или в админ-выгрузке метаданных).
- API отдаётся с `Cache-Control: no-store` для `/api/*` и `X-Content-Type-Options: nosniff` (включая `/api/health`).
- Приватные кэши Service Worker (`vp-api-v1`, `vp-pdfs-v1`) очищаются при входе, регистрации, выходе, смене аккаунта и ответе `401`, чтобы данные и PDF одного пользователя не были доступны другому после смены сессии.
- Аватар — изображение PNG/JPEG/WebP до 1,5 МБ, хранится как data-URL в профиле; отображается только владельцу и в админке.

---

## Ограничения MVP

- **Нет OCR и распознавания текста**: PDF-анализы хранятся и показываются как оригиналы во встроенном вьювере браузера (если просмотр в iframe недоступен, файл можно скачать).
- **Нет назначений, доз и диагнозов**: отчёт по опросу — информационный, основан на правилах; сервис не рекомендует начинать/отменять препараты и не подбирает дозировки.
- **Язык**: интерфейс и отчёты — на русском (поле `language` хранится в настройках со значением `ru`).
- **SQLite**: одна БД-файл в `DATA_DIR` (встроенный `node:sqlite`), рассчитана на один инстанс сервиса; для горизонтального масштабирования нужен переход на PostgreSQL.
- **Web Push**: доставка зависит от браузера, разрешений и ОС; на iOS требуются Safari 16.4+ и установка PWA на экран «Домой»; push невозможны без HTTPS (кроме localhost).
- **Офлайн-режим**: Service Worker кэширует оболочку приложения, ответы API (network-first с fallback на кэш) и открытые PDF; изменения требуют подключения к сети, при его отсутствии показывается баннер «Нет подключения к интернету…».
- **Демо-данные** (включая демо-аккаунты и PDF-заглушки) создаются автоматически при пустой БД; PDF-заглушки генерируются через `pdfkit` со шрифтом `DejaVuSans`.
- Внешние продукты (лендинги, OCR, нативные приложения, сторы, e-commerce, Firebase Analytics) в объём не входят.

---

## Дизайн и брендбук (кратко)

- **Цвета**: Forest `#1F6F5C` (шапка, акценты), Cloud `#F6F9F8` (фон), Ink `#14201C` (текст), Fresh Mint `#34C7A6` (кольцо прогресса, акценты), Citrus `#FFB020` (CTA и напоминания), Sage `#C7DAD2` (границы, вторичные элементы). Лекарства помечаются нейтральным тегом (не красным), тексты — заботливые, без запугивания.
- **Шрифты**: Manrope для заголовков и Inter для основного текста (подключены локально через `@fontsource-variable`, без внешних CDN).
- **Типографика**: H1 44/52 Bold (на смартфоне 32/38), H2 32/40 Bold (26/32), H3 22/30 SemiBold, Body L 17/27, Body M 14/22, Caption 11/16 Medium; классы `.type-h1`, `.type-h2`, `.type-h3`, `.type-body-l`, `.type-body-m`, `.type-caption` в `src/index.css`.
- **Правило 60/30/10**: 60% Cloud (фон и карточки), 30% Forest (сайдбар, шапка, основной текст/кнопки), 10% акценты — Fresh Mint (прогресс и активные состояния) и Citrus (главные CTA, напоминания, ошибки).
- **Тема**: светлая по умолчанию, тёмная — переключается в шапке или в настройках (`html.dark`, CSS-переменные, `localStorage: vp-theme`).
- **Логотип**: капсула с линией пульса (React-компонент `Logo.tsx`, иконки PWA и `favicon.svg`).
- **Адаптивность**: ПК — фиксированная боковая навигация, сетки в две колонки (список + детали), PDF-вьювер сбоку; смартфон — нижняя таб-навигация (Сегодня, Приёмы, Опрос, Анализы, Профиль), одна колонка, крупные зоны нажатия, модалки как bottom-sheet, без горизонтальной прокрутки.

---

## Проверено

Полный чеклист с отметками по каждому пункту ТЗ и таблицей найденных/исправленных дефектов — в [`QA-CHECKLIST.md`](./QA-CHECKLIST.md).

- `node backend/scripts/smoke-test.mjs` (`npm run test:api`) — **65/65** проверок API.
- QA-скрипт API (292 проверки: auth, IDOR/доступ, профиль и пароль, настройки, день, CRUD и валидации приёмов, отметки и осиротевшие логи, заметки, опрос/отчёт, PDF, уведомления/push, справочник, админка, аналитика, CSV, заголовки) — **292/292**.
- QA-скрипт планировщика на изолированной `DATA_DIR` (окна напоминаний, пропуск, выключенные напоминания, `repeat_missed = 0`, тихие часы через полночь, отметка `taken`, администратор, заблокированный пользователь, `course_ending`/`course_ended`, будущие/завершённые курсы) — **21/21**.
- Ручная проверка интерфейса в браузере: регистрация/вход/выход, онбординг, главная (прогресс, серия, календарь дней, ближайшие напоминания, заметки), приёмы и карточка приёма, отметки/снятие/задним числом, опрос и перепрохождение, анализы (загрузка, просмотр, удаление, поиск), профиль (аватар, смена пароля), настройки (тема, время, повтор, валидации), админ-панель (аналитика, пользователи, блокировка, справочник, CSV), страница 404.
- Проверка исправлений в браузере: слот «Омега-3 13:00» в 11:15 заблокирован на главной и в карточке (подсказка «Время приёма ещё не наступило»), попытка отметки через API возвращает `400`; после выхода из аккаунта остаются только `vp-shell-v1` и `vp-assets-v1`, `vp-cache-owner` удалён; вход другим аккаунтом не показывает данные и PDF предыдущего.
- Визуальный стиль по брендбуку проверен в браузере: светлая тема (Cloud `#F6F9F8`, Forest-сайдбар, Citrus-CTA, нейтральные теги лекарств) и тёмная (Ink `#14201C`, Forest-tinted карточки, Cloud-текст), размеры заголовков H1 44/52, H2 32/40, H3 22/30, Body 14/22, мобильный iframe 390×844 — без горизонтального скролла и ошибок в консоли.
- Адаптив для ширины 390×844: все основные страницы, нижняя навигация, bottom-sheet модалки и полноэкранная панель уведомлений — без горизонтального скролла; тёмная тема проверена на главной и в карточке приёма.
- Service Worker активен, кэши `vp-shell-v1`, `vp-api-v1`, `vp-assets-v1`, `vp-pdfs-v1` создаются по мере использования; финальная демо-БД пересоздана после прогона QA (4 пользователя, 12 категорий, 12 приёмов, 232 отметки, 3 заметки, 1 опрос, 2 PDF, 10 уведомлений).

> Живую доставку Web Push и полный офлайн-режим стоит проверить вручную в целевом браузере на HTTPS-домене (в тестовом окружении разрешение на уведомления было заблокировано).
