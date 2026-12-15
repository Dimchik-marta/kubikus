'use strict';

// Локальный стенд: отдаёт игру и пробрасывает /api в обработчик (store.js: файловый режим).
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
process.env.KUB_DATA_DIR = path.join(ROOT, '.tmp', 'orders');
process.env.KUB_SECRET = 'kubikus/offline-activation/2026-01';
process.env.YOOMONEY_NOTIFY_SECRET = 'local-notify';
process.env.YOOMONEY_WALLET = '4100111111111111';
process.env.RETURN_URL = 'http://localhost:4173/index.html';
process.env.PLAN_DAYS = '7';
process.env.ADMIN_PASSWORD = 'local-admin-test';

const { handler } = require('../server/index');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost:4173');
  if (url.pathname === '/api') {
    const body = await new Promise((resolve) => {
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });
    const out = await handler({
      httpMethod: req.method,
      queryStringParameters: Object.fromEntries(url.searchParams),
      body,
      isBase64Encoded: false,
    });
    res.writeHead(out.statusCode, out.headers);
    res.end(out.body);
    return;
  }
  const rel = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = path.join(ROOT, decodeURIComponent(rel));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});

server.listen(4173, () => console.log('http://localhost:4173/'));
