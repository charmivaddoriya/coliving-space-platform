'use strict';
const db = require('./lib/store');
const { hashPassword, checkPassword, sign } = require('./lib/auth');
const { compatibility, roomCompatibility, isProfileComplete } = require('./lib/matching');

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const bad = (m) => new HttpError(400, m);
const need = (cond, status, m) => { if (!cond) throw new HttpError(status, m); };
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------- views ----------
const PROFILE_KEYS = ['gender', 'age', 'occupation', 'city', 'budget', 'sleep', 'cleanliness', 'noise', 'guests', 'smoking', 'drinking', 'diet', 'bio'];
const ENUMS = {
  gender: ['male', 'female', 'other'], occupation: ['student', 'professional'],
  sleep: ['early', 'flexible', 'late'], guests: ['never', 'sometimes', 'often'],
  smoking: ['no', 'outside', 'yes'], drinking: ['no', 'social', 'yes'], diet: ['veg', 'nonveg', 'any'],
};
const selfView = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, phone: u.phone, verified: u.verified, profile: u.profile || {}, profileComplete: isProfileComplete(u.profile) });
const publicView = (u) => ({ id: u.id, name: u.name, verified: u.verified, gender: u.profile?.gender, occupation: u.profile?.occupation, bio: u.profile?.bio, sleep: u.profile?.sleep, cleanliness: u.profile?.cleanliness, noise: u.profile?.noise, guests: u.profile?.guests, smoking: u.profile?.smoking, drinking: u.profile?.drinking, diet: u.profile?.diet });
const spotsLeft = (r) => Math.max(0, r.capacity - r.occupants.length);

function roomView(room, viewer, detail = false) {
  const p = db.get('properties', room.propertyId);
  const occ = room.occupants.map((id) => db.get('users', id)).filter(Boolean);
  const compat = viewer?.role === 'tenant' && isProfileComplete(viewer.profile) ? roomCompatibility(viewer.profile, occ.map((o) => o.profile || {})) : null;
  const out = {
    ...room, occupants: undefined, occupantCount: occ.length, spotsLeft: spotsLeft(room),
    property: { id: p.id, name: p.name, city: p.city, location: p.location, amenities: p.amenities, genderPref: p.genderPref, rules: p.rules, description: p.description, ownerVerified: !!db.get('users', p.ownerId)?.verified },
    compatibility: compat,
  };
  if (detail) out.roommates = occ.map(publicView).map((o) => ({ ...o, compatibility: viewer?.role === 'tenant' && isProfileComplete(viewer.profile) ? compatibility(viewer.profile, db.get('users', o.id).profile || {}) : null }));
  return out;
}

// ---------- validation ----------
function validateProfile(b) {
  const p = {};
  for (const k of PROFILE_KEYS) {
    if (b[k] === undefined || b[k] === '') continue;
    if (ENUMS[k]) { need(ENUMS[k].includes(b[k]), 400, `Invalid ${k}`); p[k] = b[k]; }
    else if (['age', 'budget'].includes(k)) { const n = num(b[k]); need(n !== null && n > 0, 400, `Invalid ${k}`); p[k] = n; }
    else if (['cleanliness', 'noise'].includes(k)) { const n = num(b[k]); need(n >= 1 && n <= 5, 400, `${k} must be 1-5`); p[k] = n; }
    else p[k] = str(b[k], k === 'bio' ? 300 : 80);
  }
  return p;
}
function validateProperty(b) {
  const name = str(b.name, 100), city = str(b.city, 60), location = str(b.location, 120);
  need(name && city && location, 400, 'name, city and location are required');
  const genderPref = ['any', 'male', 'female'].includes(b.genderPref) ? b.genderPref : 'any';
  const known = db.all('amenities').map((a) => a.name);
  const amenities = (Array.isArray(b.amenities) ? b.amenities : []).filter((a) => known.includes(a));
  return { name, city, location, genderPref, amenities, description: str(b.description, 600), rules: str(b.rules, 600) };
}
function validateRoom(b) {
  const type = b.type; need(['shared', 'private'].includes(type), 400, 'type must be shared or private');
  const rent = num(b.rent), deposit = num(b.deposit), capacity = num(b.capacity);
  need(rent > 0 && deposit >= 0 && capacity >= 1 && capacity <= 12, 400, 'rent, deposit and capacity (1-12) are required');
  need(type === 'shared' || capacity === 1, 400, 'private rooms have capacity 1');
  const availableFrom = str(b.availableFrom, 10) || new Date().toISOString().slice(0, 10);
  need(!Number.isNaN(Date.parse(availableFrom)), 400, 'Invalid availableFrom date');
  return { type, rent, deposit, capacity, availableFrom, label: str(b.label, 60) };
}
const ownProperty = (u, id) => { const p = db.get('properties', id); need(p, 404, 'Property not found'); need(u.role === 'admin' || p.ownerId === u.id, 403, 'Not your property'); return p; };

// ---------- handlers ----------
const routes = [];
const on = (method, pattern, roles, handler) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), roles, handler });

// Auth
on('POST', '/api/auth/register', null, ({ body }) => {
  const email = str(body.email, 120).toLowerCase(), name = str(body.name, 80);
  need(name && EMAIL.test(email), 400, 'Valid name and email are required');
  need(str(body.password, 200).length >= 8, 400, 'Password must be at least 8 characters');
  const role = body.role === 'owner' ? 'owner' : 'tenant'; // admin accounts cannot self-register
  need(!db.all('users').some((u) => u.email === email), 409, 'Email already registered');
  const u = db.insert('users', { name, email, phone: str(body.phone, 20), role, passwordHash: hashPassword(String(body.password)), verified: false, profile: {}, lastActive: new Date().toISOString() });
  return { status: 201, data: { token: sign({ id: u.id, role: u.role }), user: selfView(u) } };
});
on('POST', '/api/auth/login', null, ({ body }) => {
  const u = db.all('users').find((x) => x.email === str(body.email, 120).toLowerCase());
  need(u && checkPassword(String(body.password || ''), u.passwordHash), 401, 'Invalid email or password');
  need(!u.blocked, 403, 'Account suspended');
  return { token: sign({ id: u.id, role: u.role }), user: selfView(u) };
});
on('GET', '/api/me', ['tenant', 'owner', 'admin'], ({ user }) => selfView(user));
on('PUT', '/api/me/profile', ['tenant', 'owner', 'admin'], ({ user, body }) => {
  const patch = validateProfile(body);
  const u = db.update('users', user.id, { profile: { ...user.profile, ...patch }, name: str(body.name, 80) || user.name, phone: body.phone !== undefined ? str(body.phone, 20) : user.phone });
  return selfView(u);
});

// Amenities
on('GET', '/api/amenities', null, () => db.all('amenities'));
on('POST', '/api/amenities', ['admin'], ({ body }) => {
  const name = str(body.name, 40); need(name, 400, 'name required');
  need(!db.all('amenities').some((a) => a.name.toLowerCase() === name.toLowerCase()), 409, 'Amenity exists');
  return { status: 201, data: db.insert('amenities', { name, category: str(body.category, 40) || 'General' }) };
});
on('DELETE', '/api/amenities/:id', ['admin'], ({ params }) => { need(db.remove('amenities', params.id), 404, 'Not found'); return { ok: true }; });

// Browse
on('GET', '/api/rooms', null, ({ query, user }) => {
  const q = (query.q || '').toLowerCase(), city = (query.city || '').toLowerCase();
  const wantAm = (query.amenities || '').split(',').filter(Boolean);
  const min = num(query.minRent), max = num(query.maxRent);
  let list = db.all('rooms').filter((r) => {
    const p = db.get('properties', r.propertyId);
    if (!p || p.status !== 'approved') return false;
    if (city && !p.city.toLowerCase().includes(city)) return false;
    if (q && !(`${p.name} ${p.location} ${p.city}`.toLowerCase().includes(q))) return false;
    if (min !== null && r.rent < min) return false;
    if (max !== null && r.rent > max) return false;
    if (query.type && r.type !== query.type) return false;
    if (query.gender && p.genderPref !== 'any' && p.genderPref !== query.gender) return false;
    if (wantAm.length && !wantAm.every((a) => p.amenities.includes(a))) return false;
    if (query.moveIn && r.availableFrom > query.moveIn) return false;
    if (query.available !== 'all' && spotsLeft(r) === 0) return false;
    return true;
  }).map((r) => roomView(r, user));
  if (query.sort === 'compat') list.sort((a, b) => (b.compatibility?.score ?? -1) - (a.compatibility?.score ?? -1));
  else if (query.sort === 'rent_desc') list.sort((a, b) => b.rent - a.rent);
  else list.sort((a, b) => a.rent - b.rent);
  return list;
});
on('GET', '/api/rooms/:id', null, ({ params, user }) => {
  const r = db.get('rooms', params.id); need(r, 404, 'Room not found');
  need(db.get('properties', r.propertyId)?.status === 'approved' || user?.role === 'admin' || db.get('properties', r.propertyId)?.ownerId === user?.id, 404, 'Room not found');
  return roomView(r, user, true);
});

// Tenant bookings
on('POST', '/api/bookings', ['tenant'], ({ user, body }) => {
  const r = db.get('rooms', body.roomId); need(r, 404, 'Room not found');
  const p = db.get('properties', r.propertyId); need(p.status === 'approved', 400, 'Listing not available');
  need(isProfileComplete(user.profile), 400, 'Complete your profile before sending a request');
  need(spotsLeft(r) > 0, 400, 'No spots left in this room');
  need(p.genderPref === 'any' || p.genderPref === user.profile.gender, 400, `This property is for ${p.genderPref} tenants only`);
  need(!db.all('bookings').some((b) => b.userId === user.id && b.roomId === r.id && ['pending', 'approved'].includes(b.status)), 409, 'You already have an active request for this room');
  const occ = r.occupants.map((id) => db.get('users', id).profile || {});
  const c = roomCompatibility(user.profile, occ);
  return { status: 201, data: db.insert('bookings', { userId: user.id, roomId: r.id, propertyId: p.id, status: 'pending', message: str(body.message, 300), moveInDate: str(body.moveInDate, 10) || r.availableFrom, score: c?.score ?? null }) };
});
const bookingView = (b) => { const r = db.get('rooms', b.roomId), p = db.get('properties', b.propertyId), u = db.get('users', b.userId); return { ...b, room: r && { id: r.id, type: r.type, rent: r.rent, deposit: r.deposit, label: r.label }, property: p && { id: p.id, name: p.name, city: p.city, location: p.location }, tenant: u && { id: u.id, name: u.name, email: u.email, phone: u.phone, verified: u.verified, profileComplete: isProfileComplete(u.profile) } }; };
on('GET', '/api/bookings/mine', ['tenant'], ({ user }) => db.where('bookings', (b) => b.userId === user.id).reverse().map(bookingView));
on('PATCH', '/api/bookings/:id/cancel', ['tenant'], ({ user, params }) => {
  const b = db.get('bookings', params.id); need(b && b.userId === user.id, 404, 'Booking not found');
  need(['pending', 'approved'].includes(b.status), 400, 'Booking cannot be cancelled');
  if (b.status === 'approved') { const r = db.get('rooms', b.roomId); db.update('rooms', r.id, { occupants: r.occupants.filter((x) => x !== user.id) }); }
  return bookingView(db.update('bookings', b.id, { status: 'cancelled' }));
});

// Complaints
on('POST', '/api/complaints', ['tenant', 'owner'], ({ user, body }) => {
  const subject = str(body.subject, 100), text = str(body.text, 1000); need(subject && text, 400, 'subject and text required');
  const propertyId = body.propertyId ? Number(body.propertyId) : null;
  need(!propertyId || db.get('properties', propertyId), 404, 'Property not found');
  return { status: 201, data: db.insert('complaints', { userId: user.id, propertyId, subject, text, status: 'open', resolution: '' }) };
});
on('GET', '/api/complaints/mine', ['tenant', 'owner'], ({ user }) => db.where('complaints', (c) => c.userId === user.id).reverse());

// Owner
on('GET', '/api/owner/properties', ['owner', 'admin'], ({ user }) => db.where('properties', (p) => user.role === 'admin' || p.ownerId === user.id).map((p) => {
  const rooms = db.where('rooms', (r) => r.propertyId === p.id);
  const cap = rooms.reduce((s, r) => s + r.capacity, 0), occ = rooms.reduce((s, r) => s + r.occupants.length, 0);
  return { ...p, rooms: rooms.map((r) => ({ ...r, occupants: r.occupants.map((id) => publicView(db.get('users', id))) , spotsLeft: spotsLeft(r) })), capacity: cap, occupied: occ, occupancyRate: cap ? Math.round((occ / cap) * 100) : 0 };
}));
on('POST', '/api/owner/properties', ['owner'], ({ user, body }) => ({ status: 201, data: db.insert('properties', { ownerId: user.id, status: 'pending', ...validateProperty(body) }) }));
on('PUT', '/api/owner/properties/:id', ['owner', 'admin'], ({ user, params, body }) => { const p = ownProperty(user, params.id); return db.update('properties', p.id, { ...validateProperty(body), status: user.role === 'admin' ? p.status : 'pending' }); });
on('POST', '/api/owner/properties/:id/rooms', ['owner'], ({ user, params, body }) => { const p = ownProperty(user, params.id); return { status: 201, data: db.insert('rooms', { propertyId: p.id, occupants: [], ...validateRoom(body) }) }; });
on('PUT', '/api/owner/rooms/:id', ['owner'], ({ user, params, body }) => {
  const r = db.get('rooms', params.id); need(r, 404, 'Room not found'); ownProperty(user, r.propertyId);
  const v = validateRoom(body); need(v.capacity >= r.occupants.length, 400, 'Capacity is below current occupants');
  return db.update('rooms', r.id, v);
});
on('DELETE', '/api/owner/rooms/:id', ['owner'], ({ user, params }) => {
  const r = db.get('rooms', params.id); need(r, 404, 'Room not found'); ownProperty(user, r.propertyId);
  need(!r.occupants.length, 400, 'Room has current tenants');
  db.remove('rooms', r.id); return { ok: true };
});
on('GET', '/api/owner/bookings', ['owner'], ({ user }) => db.where('bookings', (b) => db.get('properties', b.propertyId)?.ownerId === user.id).reverse().map((b) => ({ ...bookingView(b), compatibilityLabel: b.score == null ? 'First tenant' : b.score + '% match' })));
on('PATCH', '/api/owner/bookings/:id', ['owner'], ({ user, params, body }) => {
  const b = db.get('bookings', params.id); need(b, 404, 'Booking not found'); ownProperty(user, b.propertyId);
  need(b.status === 'pending', 400, 'Only pending requests can be decided');
  need(['approved', 'rejected'].includes(body.status), 400, 'status must be approved or rejected');
  if (body.status === 'approved') {
    const r = db.get('rooms', b.roomId); need(spotsLeft(r) > 0, 400, 'Room is full');
    db.update('rooms', r.id, { occupants: [...r.occupants, b.userId] });
  }
  return bookingView(db.update('bookings', b.id, { status: body.status, decisionNote: str(body.note, 200), decidedAt: new Date().toISOString() }));
});
on('DELETE', '/api/owner/rooms/:roomId/tenants/:userId', ['owner'], ({ user, params }) => {
  const r = db.get('rooms', params.roomId); need(r, 404, 'Room not found'); ownProperty(user, r.propertyId);
  need(r.occupants.includes(Number(params.userId)), 404, 'Tenant not in room');
  db.update('rooms', r.id, { occupants: r.occupants.filter((x) => x !== Number(params.userId)) });
  db.where('bookings', (b) => b.roomId === r.id && b.userId === Number(params.userId) && b.status === 'approved').forEach((b) => db.update('bookings', b.id, { status: 'moved_out' }));
  return { ok: true };
});
on('GET', '/api/owner/tenants', ['owner'], ({ user }) => db.where('properties', (p) => p.ownerId === user.id).flatMap((p) => db.where('rooms', (r) => r.propertyId === p.id).flatMap((r) => r.occupants.map((id) => { const u = db.get('users', id); return { userId: id, name: u.name, email: u.email, phone: u.phone, verified: u.verified, property: p.name, roomId: r.id, roomLabel: r.label || r.type }; }))));

// Admin
on('GET', '/api/admin/users', ['admin'], () => db.all('users').map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, verified: u.verified, blocked: !!u.blocked, profileComplete: isProfileComplete(u.profile), createdAt: u.createdAt })));
on('PATCH', '/api/admin/users/:id', ['admin'], ({ params, body }) => {
  const u = db.get('users', params.id); need(u, 404, 'User not found');
  need(!(u.role === 'admin' && body.blocked), 400, 'Cannot block an admin');
  const patch = {}; if (typeof body.verified === 'boolean') patch.verified = body.verified; if (typeof body.blocked === 'boolean') patch.blocked = body.blocked;
  return selfView(db.update('users', u.id, patch));
});
on('GET', '/api/admin/properties', ['admin'], ({ query }) => db.all('properties').filter((p) => !query.status || p.status === query.status).map((p) => ({ ...p, owner: db.get('users', p.ownerId)?.name, roomCount: db.where('rooms', (r) => r.propertyId === p.id).length })));
on('PATCH', '/api/admin/properties/:id', ['admin'], ({ params, body }) => {
  const p = db.get('properties', params.id); need(p, 404, 'Property not found');
  need(['approved', 'rejected', 'pending'].includes(body.status), 400, 'Invalid status');
  return db.update('properties', p.id, { status: body.status, reviewNote: str(body.note, 200) });
});
on('GET', '/api/admin/complaints', ['admin'], () => db.all('complaints').slice().reverse().map((c) => ({ ...c, user: db.get('users', c.userId)?.name, property: c.propertyId ? db.get('properties', c.propertyId)?.name : null })));
on('PATCH', '/api/admin/complaints/:id', ['admin'], ({ params, body }) => {
  const c = db.get('complaints', params.id); need(c, 404, 'Complaint not found');
  need(['open', 'in_progress', 'resolved'].includes(body.status), 400, 'Invalid status');
  return db.update('complaints', c.id, { status: body.status, resolution: str(body.resolution, 500) });
});
on('GET', '/api/admin/kpis', ['admin'], () => {
  const users = db.all('users'), tenants = users.filter((u) => u.role === 'tenant');
  const bookings = db.all('bookings'), decided = bookings.filter((b) => ['approved', 'rejected', 'moved_out'].includes(b.status));
  const approved = bookings.filter((b) => ['approved', 'moved_out'].includes(b.status));
  const rooms = db.all('rooms').filter((r) => db.get('properties', r.propertyId)?.status === 'approved');
  const cap = rooms.reduce((s, r) => s + r.capacity, 0), occ = rooms.reduce((s, r) => s + r.occupants.length, 0);
  const since = Date.now() - 30 * 864e5, pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
  const byCity = {};
  bookings.forEach((b) => { const c = db.get('properties', b.propertyId)?.city; if (c) byCity[c] = (byCity[c] || 0) + 1; });
  return {
    registeredUsers: users.length, tenants: tenants.length, owners: users.filter((u) => u.role === 'owner').length,
    profileCompletionRate: pct(tenants.filter((t) => isProfileComplete(t.profile)).length, tenants.length),
    successfulMatches: approved.filter((b) => b.score == null || b.score >= 70).length,
    bookingConversionRate: pct(approved.length, bookings.length),
    occupancyRate: pct(occ, cap), totalBeds: cap, occupiedBeds: occ,
    monthlyActiveUsers: users.filter((u) => Date.parse(u.lastActive || u.createdAt) >= since).length,
    pendingListings: db.all('properties').filter((p) => p.status === 'pending').length,
    openComplaints: db.all('complaints').filter((c) => c.status !== 'resolved').length,
    totalRequests: bookings.length, decidedRequests: decided.length,
    demandByCity: Object.entries(byCity).map(([city, requests]) => ({ city, requests })).sort((a, b) => b.requests - a.requests),
  };
});

module.exports = { routes, HttpError, selfView };
