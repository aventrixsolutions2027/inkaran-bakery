// Entry point for cPanel Application Manager (Phusion Passenger)
const fs = require('fs');
const http = require('http');
const path = require('path');

try {
  module.exports = require('./server');
} catch (startupErr) {
  const PORT = process.env.PORT || 5000;
  const nmPath = path.join(__dirname, 'node_modules');
  const hasNodeModules = fs.existsSync(nmPath);
  const sampleModules = hasNodeModules ? fs.readdirSync(nmPath).slice(0, 20) : [];
  const envExists = fs.existsSync(path.join(__dirname, '.env'));

  const report = {
    status: 'startup_error',
    nodeVersion: process.version,
    cwd: process.cwd(),
    appDir: __dirname,
    envExists,
    hasNodeModules,
    nodeModulesCount: hasNodeModules ? fs.readdirSync(nmPath).length : 0,
    sampleModules,
    error: startupErr && startupErr.message ? startupErr.message : String(startupErr),
    stack: startupErr && startupErr.stack ? startupErr.stack : '',
  };

  try {
    fs.writeFileSync(
      path.join(__dirname, 'startup-error.log'),
      `[${new Date().toISOString()}]\n${JSON.stringify(report, null, 2)}\n`
    );
  } catch {
    // Ignore write failure
  }

  const server = http.createServer((_req, res) => {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(report, null, 2));
  });

  server.listen(PORT);
  module.exports = server;
}
