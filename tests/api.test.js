'use strict';
process.env.DB_MEMORY = '1';
process.env.JWT_SECRET = 'test-secret';
const test = require('node:test');
const assert = require('node:assert');
const db = require('../server/lib/store');
const { createServer } = require('../server/index');
const { compatibility } = require('../server/lib/matching');

let base, server;
test.before(async () => {
  db.load(); db.reset(); require('../server/seed').run();
  server = createServer(); await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
});
test.after(() => server.close());

async function api(method, path, body, token) {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const login = async (email, password) => (await api('POST', '/api/auth/login', { email, password })).data.token;

test('matching: identical lifestyles score 100, opposite score low', () => {
  const a = { cleanliness: 5, sleep: 'early', noise: 1, guests: 'never', smoking: 'no', drinking: 'no', diet: 'veg' };
  const b = { cleanliness: 1, sleep: 'late', noise: 5, guests: 'often', smoking: 'yes', drinking: 'yes', diet: 'nonveg' };
  assert.equal(compatibility(a, a).score, 100);
  assert.ok(compatibility(a, b).score < 30);
});

test('auth: register, duplicate email, bad login, role guard', async () => {
  let r = await api('POST', '/api/auth/register', { name: 'T', email: 'new@x.com', password: 'password1' });
  assert.equal(r.status, 201); assert.equal(r.data.user.role, 'tenant');
  r = await api('POST', '/api/auth/register', { name: 'T', email: 'new@x.com', password: 'password1' });
  assert.equal(r.status, 409);
  r = await api('POST', '/api/auth/register', { name: 'T', email: 'adm@x.com', password: 'password1', role: 'admin' });
  assert.equal(r.data.user.role, 'tenant', 'cannot self-register as admin');
  assert.equal((await api('POST', '/api/auth/login', { email: 'new@x.com', password: 'wrong' })).status, 401);
  assert.equal((await api('GET', '/api/admin/kpis')).status, 401);
  assert.equal((await api('GET', '/api/admin/kpis', null, r.data.token)).status, 403);
});

test('browse: only approved listings, filters work, compatibility shown to tenant', async () => {
  const t = await login('tenant@coliving.test', 'Tenant@123');
  let r = await api('GET', '/api/rooms');
  assert.equal(r.data.length, 5); assert.ok(r.data.every((x) => x.property.name !== 'Green Park Hostel'));
  r = await api('GET', '/api/rooms?city=ahmedabad&type=shared&maxRent=7000', null, t);
  assert.equal(r.data.length, 1); assert.ok(r.data[0].compatibility.score > 0);
  r = await api('GET', '/api/rooms?gender=female'); assert.ok(r.data.every((x) => x.property.genderPref !== 'male'));
  r = await api('GET', '/api/rooms?amenities=Gym'); assert.equal(r.data.length, 2);
});

test('booking flow: request -> owner approves -> occupancy updates; gender + duplicate rules', async () => {
  const t = await login('tenant@coliving.test', 'Tenant@123'), o = await login('owner@coliving.test', 'Owner@123');
  const rooms = (await api('GET', '/api/rooms?city=ahmedabad&type=shared')).data;
  const roomId = rooms[0].id;
  const female = await login('meera@coliving.test', 'Tenant@123');
  assert.equal((await api('POST', '/api/bookings', { roomId }, female)).status, 400, 'gender rule');
  const b = await api('POST', '/api/bookings', { roomId, message: 'Hi' }, t);
  assert.equal(b.status, 201); assert.equal(typeof b.data.score, 'number');
  assert.equal((await api('POST', '/api/bookings', { roomId }, t)).status, 409, 'duplicate');
  const incomplete = await login('dev@coliving.test', 'Tenant@123');
  assert.equal((await api('POST', '/api/bookings', { roomId }, incomplete)).status, 400, 'profile required');
  const other = await login('owner2@coliving.test', 'Owner@123');
  assert.equal((await api('PATCH', `/api/owner/bookings/${b.data.id}`, { status: 'approved' }, other)).status, 403, 'other owner blocked');
  assert.equal((await api('PATCH', `/api/owner/bookings/${b.data.id}`, { status: 'approved' }, o)).status, 200);
  assert.equal((await api('GET', `/api/rooms/${roomId}`)).data.occupantCount, 2);
  const mine = await api('GET', '/api/bookings/mine', null, t); assert.equal(mine.data[0].status, 'approved');
  assert.equal((await api('PATCH', `/api/bookings/${b.data.id}/cancel`, {}, t)).status, 200);
  assert.equal((await api('GET', `/api/rooms/${roomId}`)).data.occupantCount, 1);
});

test('owner listing -> admin approval -> visible; admin KPIs', async () => {
  const o = await login('owner@coliving.test', 'Owner@123'), a = await login('admin@coliving.test', 'Admin@123');
  const p = await api('POST', '/api/owner/properties', { name: 'New PG', city: 'Surat', location: 'Adajan', amenities: ['WiFi', 'Fake'] }, o);
  assert.equal(p.status, 201); assert.deepEqual(p.data.amenities, ['WiFi']);
  const room = await api('POST', `/api/owner/properties/${p.data.id}/rooms`, { type: 'shared', rent: 5000, deposit: 5000, capacity: 2 }, o);
  assert.equal(room.status, 201);
  assert.equal((await api('GET', `/api/rooms/${room.data.id}`)).status, 404, 'hidden until approved');
  assert.equal((await api('PATCH', `/api/admin/properties/${p.data.id}`, { status: 'approved' }, a)).status, 200);
  assert.equal((await api('GET', `/api/rooms/${room.data.id}`)).status, 200);
  const k = (await api('GET', '/api/admin/kpis', null, a)).data;
  assert.ok(k.registeredUsers >= 7 && k.occupancyRate >= 0 && Array.isArray(k.demandByCity));
});

test('complaints + admin verify', async () => {
  const t = await login('tenant@coliving.test', 'Tenant@123'), a = await login('admin@coliving.test', 'Admin@123');
  const c = await api('POST', '/api/complaints', { subject: 'Noise', text: 'Loud neighbours' }, t); assert.equal(c.status, 201);
  assert.equal((await api('PATCH', `/api/admin/complaints/${c.data.id}`, { status: 'resolved', resolution: 'Warned' }, a)).data.status, 'resolved');
  const users = (await api('GET', '/api/admin/users', null, a)).data; const dev = users.find((u) => u.email === 'dev@coliving.test');
  assert.equal((await api('PATCH', `/api/admin/users/${dev.id}`, { verified: true }, a)).data.verified, true);
});
