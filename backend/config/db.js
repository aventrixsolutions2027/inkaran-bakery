const mysql = require('mysql2/promise');

let pool = null;

/**
 * Build a MySQL connection pool from environment variables.
 */
function createPoolConfig() {
  if (process.env.MYSQL_URI || process.env.DATABASE_URL) {
    return {
      uri: process.env.MYSQL_URI || process.env.DATABASE_URL,
      waitForConnections: true,
      connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
      queueLimit: 0,
      charset: 'utf8mb4',
      timezone: '+05:30',
      decimalNumbers: true,
    };
  }

  const host = process.env.DB_HOST || 'localhost';
  const port = Number(process.env.DB_PORT || 3306);
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD ?? '';
  const database = process.env.DB_NAME;

  if (!user || !database) {
    throw new Error(
      'MySQL configuration missing. Set DB_HOST, DB_USER, DB_PASSWORD, and DB_NAME in backend/.env.'
    );
  }

  return {
    host,
    port,
    user,
    password,
    database,
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
    queueLimit: 0,
    charset: 'utf8mb4',
    timezone: '+05:30',
    decimalNumbers: true,
  };
}

/**
 * Return the active MySQL pool, initializing it if needed.
 */
function getPool() {
  if (!pool) {
    const config = createPoolConfig();
    pool = config.uri ? mysql.createPool(config.uri) : mysql.createPool(config);
    pool.on('connection', (connection) => {
      connection.query("SET time_zone = '+05:30'");
    });
  }
  return pool;
}

/**
 * Connect and verify the MySQL database connection.
 */
async function connectDB() {
  const activePool = getPool();
  await activePool.query("SET time_zone = '+05:30'");
  await activePool.query('SELECT 1');
  const dbName = process.env.DB_NAME || 'mysql';
  const dbHost = process.env.DB_HOST || 'localhost';
  console.log(`MySQL connected: ${dbHost}/${dbName}`);
  return activePool;
}

async function closeDB() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = { connectDB, getPool, closeDB };
