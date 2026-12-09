'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const db = require('./lib/store');
const { verify } = require('./lib/auth');
const { routes, HttpError } = require('./routes');

const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
};

// very small in-memory rate limiter for auth endpoints (brute-force protection)
const hits = new Map();
function limited(ip) {
  const now = Date.now(), arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now); hits.set(ip, arr); return arr.length > 20;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 1e6) { reject(new HttpError(413, 'Body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch { reject(new HttpError(400, 'Invalid JSON')); } });
    req.on('error', reject);
  });
}
function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...HEADERS });
  res.end(body);
}

function authenticate(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  const p = m && verify(m[1]); if (!p) return null;
  const u = db.get('users', p.id);
  if (!u || u.blocked) return null;
  if (Date.now() - Date.parse(u.lastActive || 0) > 36e5) db.update('users', u.id, { lastActive: new Date().toISOString() });
  return u;
}

async function handleApi(req, res, url) {
  try {
    const route = routes.map((r) => ({ r, m: r.re.exec(url.pathname) })).find((x) => x.m && x.r.method === req.method);
    if (!route) {
      const pathMatch = routes.some((r) => r.re.test(url.pathname));
      throw new HttpError(pathMatch ? 405 : 404, pathMatch ? 'Method not allowed' : 'Not found');
    }
    if (url.pathname.startsWith('/api/auth/') && limited(req.socket.remoteAddress)) throw new HttpError(429, 'Too many attempts, try again in a minute');
    const user = authenticate(req);
    if (route.r.roles) {
      if (!user) throw new HttpError(401, 'Please log in');
      if (!route.r.roles.includes(user.role)) throw new HttpError(403, 'You do not have access to this action');
    }
    const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req) : {};
    const out = await route.r.handler({ req, user, body, params: route.m.groups || {}, query: Object.fromEntries(url.searchParams) });
    if (out && out.status && out.data !== undefined) send(res, out.status, out.data); else send(res, 200, out);
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    console.error(e); send(res, 500, { error: 'Internal server error' });
  }
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname); if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, HEADERS); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', ...HEADERS });
    res.end(buf);
  });
}

function createServer() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return handleApi(req, res, url);
    if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
    serveStatic(req, res, url);
  });
}

if (require.main === module) {
  db.load();
  if (!db.all('users').length && process.env.SEED !== 'off') require('./seed').run();
  const port = process.env.PORT || 3000;
  createServer().listen(port, () => console.log(`Co-Living platform running on http://localhost:${port}`));
}
module.exports = { createServer };
