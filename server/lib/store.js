'use strict';
// Tiny JSON-file persistence layer (zero dependencies).
// Every collection is an array of plain objects with a numeric `id`.
// To move to MongoDB/PostgreSQL, re-implement only these helpers (see docs/PRD.md section 9).
const fs = require('fs');
const path = require('path');

const FILE = process.env.DB_FILE || path.join(__dirname, '..', '..', 'data', 'db.json');
const COLLECTIONS = ['users', 'properties', 'rooms', 'bookings', 'amenities', 'complaints'];

let db = null;

function empty() {
  const d = { seq: 0 };
  COLLECTIONS.forEach((c) => (d[c] = []));
  return d;
}

function load() {
  try { db = JSON.parse(fs.readFileSync(FILE, 'utf8')); }
  catch { db = empty(); }
  COLLECTIONS.forEach((c) => { if (!db[c]) db[c] = []; });
  return db;
}

function save() {
  if (process.env.DB_MEMORY === '1') return; // used by tests
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE);
}

function reset() { db = empty(); save(); }
const all = (c) => db[c];
const get = (c, id) => db[c].find((x) => x.id === Number(id));
const where = (c, fn) => db[c].filter(fn);
function insert(c, obj) {
  const row = { id: ++db.seq, createdAt: new Date().toISOString(), ...obj };
  db[c].push(row); save(); return row;
}
function update(c, id, patch) {
  const row = get(c, id); if (!row) return null;
  Object.assign(row, patch); save(); return row;
}
function remove(c, id) {
  const i = db[c].findIndex((x) => x.id === Number(id));
  if (i < 0) return false; db[c].splice(i, 1); save(); return true;
}

module.exports = { load, save, reset, all, get, where, insert, update, remove, FILE };
