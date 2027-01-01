const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const { connectDB } = require('./config/db');
const User = require('./models/User');
const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const billRoutes = require('./routes/billRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const { requireAuth, requireAdmin } = require('./middleware/authMiddleware');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const app = express();
const PORT = process.env.PORT || 5000;

let dbReady = false;
let dbErrorMessage = null;

app.use(
  cors({
    origin: process.env.CLIENT_URL ? process.env.CLIENT_URL.split(',') : '*',
  })
);
app.use(express.json({ limit: '5mb' }));

app.get('/api/health', async (_req, res) => {
  if (!dbReady) {
    try {
      await connectDB();
      await User.ensureDefaultUsers();
      dbReady = true;
      dbErrorMessage = null;
    } catch (err) {
      dbErrorMessage = err.message;
    }
  }

  res.status(dbReady ? 200 : 500).json({
    success: dbReady,
    bakery: 'Inkaran Bakery (ஐங்கரன் வெதுப்பகம்)',
    regNo: 'VE/BR/REV/504',
    database: 'MySQL',
    status: dbReady ? 'ok' : 'db_error',
    ...(dbErrorMessage ? { error: dbErrorMessage } : {}),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/bills', requireAuth, billRoutes);
app.use('/api/analytics', requireAuth, requireAdmin, analyticsRoutes);

// Serve built React frontend when deployed together on cPanel / production
const frontendCandidates = [
  path.resolve(__dirname, 'public'),
  path.resolve(__dirname, '../frontend/build'),
];
const frontendDir = frontendCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.html')));
if (frontendDir) {
  app.use(express.static(frontendDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    return res.sendFile(path.join(frontendDir, 'index.html'));
  });
}

app.use(notFoundHandler);
app.use(errorHandler);

async function initDatabase() {
  try {
    await connectDB();
    await User.ensureDefaultUsers();
    dbReady = true;
    dbErrorMessage = null;
  } catch (err) {
    dbReady = false;
    dbErrorMessage = err.message;
    const logLine = `[${new Date().toISOString()}] Startup DB error: ${err.stack || err.message}\n`;
    try {
      fs.writeFileSync(path.join(__dirname, 'startup-error.log'), logLine, { flag: 'a' });
    } catch {
      // Ignore log file write failures
    }
    console.error('Database initialization error:', err.message);
  }
}

initDatabase();

app.listen(PORT, () => {
  console.log(`Inkaran Bakery API server running on port ${PORT}`);
});

module.exports = app;
