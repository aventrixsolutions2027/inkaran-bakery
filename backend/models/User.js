const crypto = require('crypto');
const { getPool } = require('../config/db');

function mapUser(row) {
  if (!row) return null;
  return {
    _id: String(row.id),
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    passwordHash: row.password_hash,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedPasswordHash) {
  const [salt, storedHash] = String(storedPasswordHash || '').split(':');
  if (!salt || !storedHash) return false;
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  const storedBuf = Buffer.from(storedHash, 'hex');
  const derivedBuf = Buffer.from(derived, 'hex');
  if (storedBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(storedBuf, derivedBuf);
}

async function findByUsername(username) {
  const normalized = String(username || '').trim().toLowerCase();
  if (!normalized) return null;
  const [rows] = await getPool().execute(
    'SELECT id, username, full_name, role, password_hash, is_active, created_at, updated_at FROM users WHERE username = ? LIMIT 1',
    [normalized]
  );
  return mapUser(rows[0]);
}

async function create({ username, fullName, role = 'user', passwordHash, isActive = true }) {
  const normalizedUsername = String(username || '').trim().toLowerCase();
  const normalizedRole = role === 'admin' ? 'admin' : 'user';
  const [result] = await getPool().execute(
    'INSERT INTO users (username, full_name, role, password_hash, is_active) VALUES (?, ?, ?, ?, ?)',
    [normalizedUsername, String(fullName || '').trim(), normalizedRole, passwordHash, isActive ? 1 : 0]
  );
  const [rows] = await getPool().execute(
    'SELECT id, username, full_name, role, password_hash, is_active, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
    [result.insertId]
  );
  return mapUser(rows[0]);
}

async function deleteAll() {
  await getPool().execute('DELETE FROM users');
}

async function ensureDefaultUsers() {
  const [rows] = await getPool().execute('SELECT COUNT(*) AS count FROM users');
  if (Number(rows[0]?.count || 0) > 0) return;

  await create({
    username: 'admin',
    fullName: 'Inkaran Admin',
    role: 'admin',
    passwordHash: hashPassword('admin123'),
    isActive: true,
  });
  await create({
    username: 'user',
    fullName: 'Counter Staff',
    role: 'user',
    passwordHash: hashPassword('user123'),
    isActive: true,
  });
  console.log('Initialized default MySQL users (admin/admin123, user/user123).');
}

module.exports = {
  hashPassword,
  verifyPassword,
  findByUsername,
  create,
  deleteAll,
  ensureDefaultUsers,
};
