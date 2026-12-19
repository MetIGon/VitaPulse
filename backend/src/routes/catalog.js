import { Router } from 'express';
import { all, get, run } from '../db.js';
import { HttpError, ah, cleanString, nowIso } from '../utils.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { track } from '../services/analytics.js';

const router = Router();

const TYPES = ['vitamin', 'mineral', 'supplement'];

function serializeCategory(row) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    description: row.description || '',
    createdAt: row.created_at,
  };
}

export function listCategories(type) {
  const rows = TYPES.includes(type)
    ? all('SELECT * FROM catalog_categories WHERE type = ? ORDER BY name COLLATE NOCASE', type)
    : all('SELECT * FROM catalog_categories ORDER BY CASE type WHEN \'vitamin\' THEN 1 WHEN \'mineral\' THEN 2 ELSE 3 END, name COLLATE NOCASE');
  return rows.map(serializeCategory);
}

/** Read-only directory for all authenticated users (used as name/type suggestions). */
router.get(
  '/',
  requireAuth,
  ah(async (req, res) => {
    res.json({ items: listCategories(String(req.query.type || '')) });
  }),
);

/* ------------------------- Admin-only mutations ------------------------- */

const adminRouter = Router();
adminRouter.use(requireAdmin);

adminRouter.get(
  '/',
  ah(async (req, res) => {
    res.json({ items: listCategories(String(req.query.type || '')) });
  }),
);

function validateCategory(body, existing = null) {
  const name = cleanString(body.name !== undefined ? body.name : existing?.name, { min: 2, max: 80 });
  if (!name) throw new HttpError(400, 'Название категории должно быть от 2 до 80 символов');
  const type = body.type !== undefined ? body.type : existing?.type;
  if (!TYPES.includes(type)) {
    throw new HttpError(400, 'Тип категории: витамин, минерал или добавка');
  }
  const descriptionRaw = body.description !== undefined ? body.description : existing?.description ?? '';
  const description = cleanString(descriptionRaw, { max: 400 });
  if (description === null) throw new HttpError(400, 'Описание не должно быть длиннее 400 символов');
  return { name, type, description };
}

adminRouter.post(
  '/',
  ah(async (req, res) => {
    const values = validateCategory(req.body || {});
    if (get('SELECT id FROM catalog_categories WHERE name = ? AND type = ?', values.name, values.type)) {
      throw new HttpError(409, 'Такая категория уже есть в справочнике');
    }
    const result = run(
      'INSERT INTO catalog_categories (name, type, description, created_at) VALUES (?, ?, ?, ?)',
      values.name,
      values.type,
      values.description,
      nowIso(),
    );
    track(req.user.id, 'admin_catalog_changed', { action: 'create', categoryId: Number(result.lastInsertRowid) });
    const row = get('SELECT * FROM catalog_categories WHERE id = ?', Number(result.lastInsertRowid));
    res.status(201).json({ item: serializeCategory(row) });
  }),
);

adminRouter.patch(
  '/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const row = get('SELECT * FROM catalog_categories WHERE id = ?', id);
    if (!row) throw new HttpError(404, 'Категория не найдена');
    const values = validateCategory(req.body || {}, serializeCategory(row));
    const duplicate = get(
      'SELECT id FROM catalog_categories WHERE name = ? AND type = ? AND id <> ?',
      values.name,
      values.type,
      id,
    );
    if (duplicate) throw new HttpError(409, 'Такая категория уже есть в справочнике');
    run(
      'UPDATE catalog_categories SET name = ?, type = ?, description = ? WHERE id = ?',
      values.name,
      values.type,
      values.description,
      id,
    );
    track(req.user.id, 'admin_catalog_changed', { action: 'update', categoryId: id });
    res.json({ item: serializeCategory(get('SELECT * FROM catalog_categories WHERE id = ?', id)) });
  }),
);

adminRouter.delete(
  '/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const row = get('SELECT * FROM catalog_categories WHERE id = ?', id);
    if (!row) throw new HttpError(404, 'Категория не найдена');
    run('DELETE FROM catalog_categories WHERE id = ?', id);
    track(req.user.id, 'admin_catalog_changed', { action: 'delete', categoryId: id });
    res.json({ ok: true });
  }),
);

export { adminRouter as catalogAdminRouter };
export default router;
