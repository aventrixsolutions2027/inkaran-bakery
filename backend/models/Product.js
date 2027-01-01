const { getPool } = require('../config/db');

const PRODUCT_CATEGORIES = [
  'Bread & Buns',
  'Cakes',
  'Pastries & Savories',
  'Cookies & Biscuits',
  'Beverages',
];

function mapProduct(row) {
  if (!row) return null;
  return {
    _id: String(row.id),
    id: row.id,
    name: row.name,
    tamilName: row.tamil_name || '',
    category: row.category,
    price: Number(row.price),
    unit: row.unit || 'pc',
    image: row.image || '/images/products/buns.png',
    isAvailable: Boolean(row.is_available),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function createValidationError(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function normalizeProductInput(payload, { isUpdate = false } = {}) {
  const out = {};

  if (!isUpdate || payload.name !== undefined) {
    const name = String(payload.name || '').trim();
    if (!name) throw createValidationError('Product name is required.');
    out.name = name;
  }

  if (!isUpdate || payload.tamilName !== undefined) {
    out.tamilName = payload.tamilName ? String(payload.tamilName).trim() : '';
  }

  if (!isUpdate || payload.category !== undefined) {
    const category = String(payload.category || '').trim();
    if (!PRODUCT_CATEGORIES.includes(category)) {
      throw createValidationError(`Invalid category. Allowed: ${PRODUCT_CATEGORIES.join(', ')}`);
    }
    out.category = category;
  }

  if (!isUpdate || payload.price !== undefined) {
    const price = Number(payload.price);
    if (Number.isNaN(price) || price < 0) {
      throw createValidationError('Price cannot be negative.');
    }
    out.price = Math.round(price * 100) / 100;
  }

  if (!isUpdate || payload.unit !== undefined) {
    out.unit = payload.unit ? String(payload.unit).trim() : 'pc';
  }

  if (!isUpdate || payload.image !== undefined) {
    out.image = payload.image ? String(payload.image).trim() : '/images/products/buns.png';
  }

  if (!isUpdate || payload.isAvailable !== undefined) {
    out.isAvailable = payload.isAvailable === undefined ? true : Boolean(payload.isAvailable);
  }

  return out;
}

async function findAll({ category, search, availableOnly } = {}) {
  const conditions = [];
  const params = [];

  if (category && category !== 'All') {
    conditions.push('category = ?');
    params.push(category);
  }

  if (availableOnly === 'true' || availableOnly === true) {
    conditions.push('is_available = 1');
  }

  if (search && String(search).trim()) {
    const like = `%${String(search).trim()}%`;
    conditions.push('(name LIKE ? OR tamil_name LIKE ?)');
    params.push(like, like);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const [rows] = await getPool().execute(
    `SELECT * FROM products ${whereClause} ORDER BY category ASC, name ASC`,
    params
  );
  return rows.map(mapProduct);
}

async function findById(id) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return null;
  const [rows] = await getPool().execute('SELECT * FROM products WHERE id = ? LIMIT 1', [numId]);
  return mapProduct(rows[0]);
}

async function findByName(name) {
  const normalized = String(name || '').trim();
  if (!normalized) return null;
  const [rows] = await getPool().execute(
    'SELECT * FROM products WHERE LOWER(name) = LOWER(?) LIMIT 1',
    [normalized]
  );
  return mapProduct(rows[0]);
}

async function create(payload) {
  const data = normalizeProductInput(payload, { isUpdate: false });
  const [result] = await getPool().execute(
    `INSERT INTO products
      (name, tamil_name, category, price, unit, image, is_available)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      data.name,
      data.tamilName,
      data.category,
      data.price,
      data.unit,
      data.image,
      data.isAvailable ? 1 : 0,
    ]
  );
  return findById(result.insertId);
}

async function updateById(id, payload) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return null;

  const data = normalizeProductInput(payload, { isUpdate: true });
  const columnMap = {
    name: 'name',
    tamilName: 'tamil_name',
    category: 'category',
    price: 'price',
    unit: 'unit',
    image: 'image',
    isAvailable: 'is_available',
  };

  const assignments = [];
  const params = [];
  for (const [key, col] of Object.entries(columnMap)) {
    if (data[key] !== undefined) {
      assignments.push(`${col} = ?`);
      params.push(key === 'isAvailable' ? (data[key] ? 1 : 0) : data[key]);
    }
  }

  if (assignments.length === 0) {
    return findById(numId);
  }

  params.push(numId);
  const [result] = await getPool().execute(
    `UPDATE products SET ${assignments.join(', ')} WHERE id = ?`,
    params
  );
  if (result.affectedRows === 0) return null;
  return findById(numId);
}

async function deleteById(id) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return null;
  const existing = await findById(numId);
  if (!existing) return null;
  await getPool().execute('DELETE FROM products WHERE id = ?', [numId]);
  return existing;
}

async function countAll() {
  const [rows] = await getPool().execute('SELECT COUNT(*) AS count FROM products');
  return Number(rows[0]?.count || 0);
}

async function deleteAll() {
  await getPool().execute('DELETE FROM products');
}

module.exports = {
  PRODUCT_CATEGORIES,
  findAll,
  findById,
  findByName,
  create,
  updateById,
  deleteById,
  countAll,
  deleteAll,
};
