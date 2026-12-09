(() => {
'use strict';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');
const cap = (s) => String(s || '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
let token = localStorage.getItem('token'), me = null, amenities = [];
const state = { filters: {}, ownerTab: 'properties', adminTab: 'overview' };

async function api(method, path, body) {
  const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) { logout(true); }
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}
function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : ''); clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ''), 3200); }
function logout(silent) { token = null; me = null; localStorage.removeItem('token'); renderNav(); if (!silent) toast('Logged out'); location.hash = '#/login'; }
const setSession = (d) => { token = d.token; me = d.user; localStorage.setItem('token', token); renderNav(); };

// ---------- helpers ----------
const scoreColor = (s) => `hsl(${Math.round((s / 100) * 120)},60%,38%)`;
const scoreBadge = (c) => (c && c.score != null ? `<span class="score" style="background:${scoreColor(c.score)}" title="${esc(c.label)}">${c.score}%</span>` : '');
const statusTag = (s) => `<span class="tag ${{ approved: 'ok', resolved: 'ok', pending: 'warn', open: 'warn', in_progress: 'warn', rejected: 'bad', cancelled: 'bad', moved_out: '' }[s] || ''}">${cap(s)}</span>`;
const checks = (name, sel = []) => `<div class="checks">${amenities.map((a) => `<label><input type="checkbox" name="${name}" value="${esc(a.name)}" ${sel.includes(a.name) ? 'checked' : ''}>${esc(a.name)}</label>`).join('')}</div>`;
const opts = (list, cur) => list.map(([v, l]) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${l}</option>`).join('');
function formObj(f) {
  const o = {};
  new FormData(f).forEach((v, k) => { if (o[k] === undefined) o[k] = v; else o[k] = [].concat(o[k], v); });
  f.querySelectorAll('input[type=checkbox]').forEach((c) => { if (!Array.isArray(o[c.name])) o[c.name] = o[c.name] === undefined ? [] : [o[c.name]]; });
  return o;
}
const need = (roles) => { if (!me) { location.hash = '#/login'; return false; } if (roles && !roles.includes(me.role)) { $('#app').innerHTML = '<div class="empty">You do not have access to this page.</div>'; return false; } return true; };

// ---------- nav ----------
function renderNav() {
  const l = (h, t) => `<a href="#/${h}" data-h="${h}">${t}</a>`;
  let html = l('', 'Browse');
  if (!me) html += l('login', 'Log in') + l('register', 'Sign up');
  else {
    if (me.role === 'tenant') html += l('bookings', 'My Bookings') + l('profile', 'My Profile');
    if (me.role === 'owner') html += l('owner', 'Owner Dashboard') + l('profile', 'Account');
    if (me.role === 'admin') html += l('admin', 'Admin Dashboard');
    html += `<button data-click="logout">Log out (${esc(me.name.split(' ')[0])})</button>`;
  }
  $('#navLinks').innerHTML = html; markActive();
}
function markActive() { const h = location.hash.replace('#/', '').split('/')[0]; document.querySelectorAll('#navLinks a').forEach((a) => a.classList.toggle('active', a.dataset.h === h)); $('#navLinks').classList.remove('open'); }

// ---------- views ----------
async function viewBrowse() {
  const f = state.filters;
  $('#app').innerHTML = `
  <div class="hero"><h1>Find a home. Find your people.</h1><p>Verified shared rooms and apartments with roommate compatibility scores.</p></div>
  <form class="card f" data-act="search">
    <label>Search<input name="q" placeholder="Area, property…" value="${esc(f.q)}"></label>
    <label>City<input name="city" placeholder="e.g. Ahmedabad" value="${esc(f.city)}"></label>
    <label>Min rent (₹)<input name="minRent" type="number" min="0" value="${esc(f.minRent)}"></label>
    <label>Max rent (₹)<input name="maxRent" type="number" min="0" value="${esc(f.maxRent)}"></label>
    <label>Room type<select name="type">${opts([['', 'Any'], ['shared', 'Shared'], ['private', 'Private']], f.type || '')}</select></label>
    <label>Gender preference<select name="gender">${opts([['', 'Any'], ['male', 'Male'], ['female', 'Female']], f.gender || '')}</select></label>
    <label>Move-in by<input name="moveIn" type="date" value="${esc(f.moveIn)}"></label>
    <label>Sort by<select name="sort">${opts([['rent', 'Rent: low to high'], ['rent_desc', 'Rent: high to low'], ['compat', 'Best roommate match']], f.sort || 'rent')}</select></label>
    <div class="full"><div class="muted">Amenities</div>${checks('amenities', [].concat(f.amenities || []))}</div>
    <div class="full row"><button class="btn">Search</button><button type="button" class="btn ghost" data-click="clearFilters">Reset</button></div>
  </form>
  <div id="results"><div class="empty">Loading…</div></div>`;
  const q = new URLSearchParams();
  Object.entries(f).forEach(([k, v]) => { if (Array.isArray(v)) { if (v.length) q.set(k, v.join(',')); } else if (v) q.set(k, v); });
  const rooms = await api('GET', '/api/rooms?' + q);
  const hint = me?.role === 'tenant' && !me.profileComplete ? `<div class="card">Complete your <a href="#/profile">profile</a> to see compatibility scores.</div>` : '';
  $('#results').innerHTML = hint + (rooms.length ? `<div class="muted" style="margin:6px 0">${rooms.length} room(s) found</div><div class="grid">${rooms.map(roomCard).join('')}</div>` : '<div class="empty">No rooms match your filters.</div>');
}
function roomCard(r) {
  const p = r.property;
  return `<div class="card"><div class="row between"><h3>${esc(p.name)}</h3>${scoreBadge(r.compatibility)}</div>
  <div class="muted">${esc(p.location)}, ${esc(p.city)}</div>
  <div class="price" style="margin:8px 0">${inr(r.rent)}<span class="muted"> /month</span></div>
  <div><span class="tag brand">${cap(r.type)}</span><span class="tag">${r.spotsLeft} of ${r.capacity} spots left</span><span class="tag">${p.genderPref === 'any' ? 'Any gender' : cap(p.genderPref) + ' only'}</span>${p.ownerVerified ? '<span class="tag ok">Verified owner</span>' : ''}</div>
  <div class="muted" style="margin:6px 0">${p.amenities.slice(0, 4).map(esc).join(' · ')}</div>
  <a class="btn sm" href="#/room/${r.id}">View details</a></div>`;
}

async function viewRoom(id) {
  const r = await api('GET', '/api/rooms/' + id), p = r.property;
  const c = r.compatibility;
  $('#app').innerHTML = `<a href="#/">← Back to results</a>
  <div class="card" style="margin-top:10px"><div class="row between"><h1 style="margin:0">${esc(p.name)}</h1>${scoreBadge(c)}</div>
    <div class="muted">${esc(p.location)}, ${esc(p.city)} · ${esc(r.label || cap(r.type) + ' room')}</div>
    <p>${esc(p.description)}</p>
    <div class="row" style="gap:24px"><div><div class="muted">Rent</div><div class="price">${inr(r.rent)}</div></div><div><div class="muted">Deposit</div><div class="price">${inr(r.deposit)}</div></div><div><div class="muted">Available from</div><b>${esc(r.availableFrom)}</b></div><div><div class="muted">Spots left</div><b>${r.spotsLeft} / ${r.capacity}</b></div></div>
    <h2>Amenities</h2><div>${p.amenities.map((a) => `<span class="tag brand">${esc(a)}</span>`).join('') || '<span class="muted">None listed</span>'}</div>
    <h2>House rules</h2><p>${esc(p.rules) || '<span class="muted">No rules listed</span>'}</p></div>
  <div class="card"><h2 style="margin-top:0">Current roommates</h2>${r.roommates.length ? r.roommates.map((m) => `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><div><b>${esc(m.name)}</b> ${m.verified ? '<span class="tag ok">Verified</span>' : ''}<div class="muted">${cap(m.occupation)} · ${cap(m.sleep)} sleeper · Cleanliness ${m.cleanliness}/5 · Guests: ${esc(m.guests)} · Smoking: ${esc(m.smoking)}</div>${m.bio ? `<div class="muted">“${esc(m.bio)}”</div>` : ''}</div>${scoreBadge(m.compatibility)}</div>`).join('') : '<div class="muted">No one has moved in yet. You would be the first.</div>'}
  ${c ? `<h3 style="margin-top:14px">Why this score?</h3>${c.breakdown.map((b) => `<div class="row between"><span>${esc(b.factor)}</span><span class="muted">${b.match}%</span></div><div class="bar"><i style="width:${b.match}%"></i></div>`).join('')}` : me?.role === 'tenant' ? '<p class="muted">Complete your profile to see your compatibility.</p>' : ''}</div>
  <div class="card"><h2 style="margin-top:0">Request this room</h2>${!me ? '<a class="btn" href="#/login">Log in to send a request</a>' : me.role !== 'tenant' ? '<div class="muted">Only tenants can send booking requests.</div>' : r.spotsLeft === 0 ? '<div class="muted">This room is full.</div>' : `<form class="f" data-act="book"><input type="hidden" name="roomId" value="${r.id}"><label>Move-in date<input type="date" name="moveInDate" value="${esc(r.availableFrom)}"></label><label class="full">Message to owner<textarea name="message" rows="2" maxlength="300" placeholder="Introduce yourself briefly"></textarea></label><div class="full"><button class="btn">Send booking request</button></div></form>`}</div>`;
}

function viewAuth(mode) {
  const reg = mode === 'register';
  $('#app').innerHTML = `<div class="card" style="max-width:460px;margin:20px auto"><h1>${reg ? 'Create your account' : 'Welcome back'}</h1>
  <form class="f" style="grid-template-columns:1fr" data-act="${mode}">
    ${reg ? '<label>Full name<input name="name" required maxlength="80"></label>' : ''}
    <label>Email<input type="email" name="email" required></label>
    <label>Password${reg ? ' (min 8 characters)' : ''}<input type="password" name="password" required minlength="${reg ? 8 : 1}"></label>
    ${reg ? '<label>I am a<select name="role"><option value="tenant">Tenant (looking for a room)</option><option value="owner">Property owner / manager</option></select></label>' : ''}
    <button class="btn">${reg ? 'Sign up' : 'Log in'}</button></form>
  <p class="muted">${reg ? 'Have an account? <a href="#/login">Log in</a>' : 'New here? <a href="#/register">Sign up</a>'}</p>
  ${reg ? '' : '<div class="demo"><b>Demo accounts</b><br>Tenant: tenant@coliving.test / Tenant@123<br>Owner: owner@coliving.test / Owner@123<br>Admin: admin@coliving.test / Admin@123</div>'}</div>`;
}

function viewProfile() {
  if (!need()) return;
  const p = me.profile || {}, t = me.role === 'tenant';
  $('#app').innerHTML = `<h1>${t ? 'My Profile' : 'My Account'}</h1>
  ${t ? `<div class="card">${me.profileComplete ? '<span class="tag ok">Profile complete</span> Your compatibility scores are active.' : '<span class="tag warn">Incomplete</span> Fill in every field to send booking requests and see match scores.'} ${me.verified ? '<span class="tag ok">Verified by admin</span>' : '<span class="tag">Awaiting verification</span>'}</div>` : ''}
  <form class="card f" data-act="saveProfile">
    <label>Full name<input name="name" value="${esc(me.name)}" required></label>
    <label>Phone<input name="phone" value="${esc(me.phone)}"></label>
    ${t ? `<label>Gender<select name="gender">${opts([['', 'Select'], ['male', 'Male'], ['female', 'Female'], ['other', 'Other']], p.gender || '')}</select></label>
    <label>Age<input type="number" name="age" min="16" max="80" value="${esc(p.age)}"></label>
    <label>I am a<select name="occupation">${opts([['', 'Select'], ['student', 'Student'], ['professional', 'Working professional']], p.occupation || '')}</select></label>
    <label>Preferred city<input name="city" value="${esc(p.city)}"></label>
    <label>Monthly budget (₹)<input type="number" name="budget" min="1000" value="${esc(p.budget)}"></label>
    <label>Sleep schedule<select name="sleep">${opts([['', 'Select'], ['early', 'Early bird'], ['flexible', 'Flexible'], ['late', 'Night owl']], p.sleep || '')}</select></label>
    <label>Cleanliness (1 relaxed – 5 spotless)<input type="number" name="cleanliness" min="1" max="5" value="${esc(p.cleanliness)}"></label>
    <label>Noise tolerance (1 silent – 5 lively)<input type="number" name="noise" min="1" max="5" value="${esc(p.noise)}"></label>
    <label>Guests<select name="guests">${opts([['', 'Select'], ['never', 'Never'], ['sometimes', 'Sometimes'], ['often', 'Often']], p.guests || '')}</select></label>
    <label>Smoking<select name="smoking">${opts([['', 'Select'], ['no', 'No'], ['outside', 'Only outside'], ['yes', 'Yes']], p.smoking || '')}</select></label>
    <label>Drinking<select name="drinking">${opts([['', 'Select'], ['no', 'No'], ['social', 'Socially'], ['yes', 'Yes']], p.drinking || '')}</select></label>
    <label>Food habits<select name="diet">${opts([['', 'Select'], ['veg', 'Vegetarian'], ['nonveg', 'Non-vegetarian'], ['any', 'Anything']], p.diet || '')}</select></label>
    <label class="full">About me<textarea name="bio" rows="2" maxlength="300">${esc(p.bio)}</textarea></label>` : ''}
    <div class="full"><button class="btn">Save</button></div></form>`;
}

async function viewBookings() {
  if (!need(['tenant'])) return;
  const [bk, cs] = await Promise.all([api('GET', '/api/bookings/mine'), api('GET', '/api/complaints/mine')]);
  const props = [...new Map(bk.filter((b) => b.property).map((b) => [b.property.id, b.property])).values()];
  $('#app').innerHTML = `<h1>My Bookings</h1>${bk.length ? bk.map((b) => `<div class="card"><div class="row between"><h3>${esc(b.property?.name)}</h3>${statusTag(b.status)}</div><div class="muted">${esc(b.property?.location)}, ${esc(b.property?.city)} · ${cap(b.room?.type)} room · ${inr(b.room?.rent)}/mo · Move-in ${esc(b.moveInDate)}</div>${b.score != null ? `<div>Compatibility at request: ${b.score}%</div>` : ''}${b.decisionNote ? `<div class="muted">Owner note: ${esc(b.decisionNote)}</div>` : ''}${['pending', 'approved'].includes(b.status) ? `<button class="btn sm danger" style="margin-top:8px" data-click="cancelBooking" data-id="${b.id}">Cancel</button>` : ''}</div>`).join('') : '<div class="empty">No booking requests yet. <a href="#/">Browse rooms</a></div>'}
  <h2>Report an issue</h2><form class="card f" data-act="complaint"><label>Subject<input name="subject" required maxlength="100"></label><label>Property (optional)<select name="propertyId">${opts([['', '—'], ...props.map((p) => [p.id, p.name])], '')}</select></label><label class="full">Details<textarea name="text" rows="3" required maxlength="1000"></textarea></label><div class="full"><button class="btn">Submit complaint</button></div></form>
  ${cs.length ? `<h2>My complaints</h2>${cs.map((c) => `<div class="card"><div class="row between"><b>${esc(c.subject)}</b>${statusTag(c.status)}</div><div class="muted">${esc(c.text)}</div>${c.resolution ? `<div>Admin: ${esc(c.resolution)}</div>` : ''}</div>`).join('')}` : ''}`;
}

const propForm = (p) => `<form class="f" data-act="${p ? 'editProperty' : 'addProperty'}" ${p ? `data-id="${p.id}"` : ''}>
  <label>Name<input name="name" required value="${esc(p?.name)}"></label><label>City<input name="city" required value="${esc(p?.city)}"></label>
  <label>Location / area<input name="location" required value="${esc(p?.location)}"></label>
  <label>Gender preference<select name="genderPref">${opts([['any', 'Any'], ['male', 'Male only'], ['female', 'Female only']], p?.genderPref || 'any')}</select></label>
  <label class="full">Description<textarea name="description" rows="2">${esc(p?.description)}</textarea></label>
  <label class="full">House rules<textarea name="rules" rows="2">${esc(p?.rules)}</textarea></label>
  <div class="full"><div class="muted">Amenities</div>${checks('amenities', p?.amenities || [])}</div>
  <div class="full"><button class="btn">${p ? 'Save changes (re-submits for approval)' : 'Submit for approval'}</button></div></form>`;
const roomForm = (pid, r) => `<form class="f" data-act="${r ? 'editRoom' : 'addRoom'}" data-id="${r ? r.id : pid}">
  <label>Label<input name="label" placeholder="Room A (3-sharing)" value="${esc(r?.label)}"></label>
  <label>Type<select name="type">${opts([['shared', 'Shared'], ['private', 'Private']], r?.type || 'shared')}</select></label>
  <label>Rent (₹/month)<input type="number" name="rent" min="1" required value="${esc(r?.rent)}"></label><label>Deposit (₹)<input type="number" name="deposit" min="0" required value="${esc(r?.deposit)}"></label>
  <label>Capacity (beds)<input type="number" name="capacity" min="1" max="12" required value="${esc(r?.capacity || 1)}"></label><label>Available from<input type="date" name="availableFrom" value="${esc(r?.availableFrom)}"></label>
  <div class="full"><button class="btn sm">${r ? 'Update room' : 'Add room'}</button></div></form>`;

async function viewOwner() {
  if (!need(['owner'])) return;
  const tab = state.ownerTab;
  let body = '';
  if (tab === 'properties') {
    const props = await api('GET', '/api/owner/properties');
    body = `<details class="card"><summary><b>+ Add a property</b></summary><div style="margin-top:12px">${propForm()}</div></details>` + (props.length ? props.map((p) => `<div class="card"><div class="row between"><h3>${esc(p.name)}</h3>${statusTag(p.status)}</div><div class="muted">${esc(p.location)}, ${esc(p.city)} · Occupancy ${p.occupancyRate}% (${p.occupied}/${p.capacity} beds)</div><div class="bar" style="margin:8px 0"><i style="width:${p.occupancyRate}%"></i></div>
      <div class="scroll"><table><tr><th>Room</th><th>Rent</th><th>Beds</th><th>Tenants</th><th></th></tr>${p.rooms.map((r) => `<tr><td>${esc(r.label || r.type)}<br><span class="muted">${cap(r.type)}</span></td><td>${inr(r.rent)}</td><td>${r.occupants.length}/${r.capacity}</td><td>${r.occupants.map((o) => `${esc(o.name)} <button class="btn sm danger" data-click="moveOut" data-room="${r.id}" data-user="${o.id}">Move out</button>`).join('<br>') || '—'}</td><td><details><summary>Edit</summary>${roomForm(p.id, r)}${r.occupants.length ? '' : `<button class="btn sm danger" data-click="delRoom" data-id="${r.id}">Delete room</button>`}</details></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No rooms yet</td></tr>'}</table></div>
      <details style="margin-top:10px"><summary>+ Add room</summary>${roomForm(p.id)}</details><details style="margin-top:6px"><summary>Edit property details</summary>${propForm(p)}</details></div>`).join('') : '<div class="empty">No properties yet.</div>');
  } else if (tab === 'requests') {
    const bk = await api('GET', '/api/owner/bookings');
    body = bk.length ? bk.map((b) => `<div class="card"><div class="row between"><h3>${esc(b.tenant?.name)} ${b.tenant?.verified ? '<span class="tag ok">Verified</span>' : '<span class="tag warn">Unverified</span>'}</h3>${statusTag(b.status)}</div><div class="muted">${esc(b.property?.name)} · ${esc(b.room?.label || b.room?.type)} · Move-in ${esc(b.moveInDate)} · ${esc(b.tenant?.email)}</div><div>Roommate compatibility: <b>${esc(b.compatibilityLabel)}</b></div>${b.message ? `<div class="muted">“${esc(b.message)}”</div>` : ''}${b.status === 'pending' ? `<div class="row" style="margin-top:8px"><button class="btn sm ok" data-click="decide" data-id="${b.id}" data-s="approved">Approve</button><button class="btn sm danger" data-click="decide" data-id="${b.id}" data-s="rejected">Reject</button></div>` : ''}</div>`).join('') : '<div class="empty">No booking requests yet.</div>';
  } else {
    const tn = await api('GET', '/api/owner/tenants');
    body = tn.length ? `<div class="card scroll"><table><tr><th>Tenant</th><th>Contact</th><th>Property</th><th>Room</th></tr>${tn.map((t) => `<tr><td>${esc(t.name)} ${t.verified ? '<span class="tag ok">Verified</span>' : ''}</td><td>${esc(t.email)}<br>${esc(t.phone)}</td><td>${esc(t.property)}</td><td>${esc(t.roomLabel)}</td></tr>`).join('')}</table></div>` : '<div class="empty">No current tenants.</div>';
  }
  $('#app').innerHTML = `<h1>Owner Dashboard</h1><div class="tabs">${[['properties', 'My properties'], ['requests', 'Booking requests'], ['tenants', 'Current tenants']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-click="ownerTab" data-t="${k}">${l}</button>`).join('')}</div>${body}`;
}

async function viewAdmin() {
  if (!need(['admin'])) return;
  const tab = state.adminTab; let body = '';
  if (tab === 'overview') {
    const k = await api('GET', '/api/admin/kpis'), mx = Math.max(1, ...k.demandByCity.map((d) => d.requests));
    const K = [['Registered users', k.registeredUsers], ['Profile completion', k.profileCompletionRate + '%'], ['Successful matches', k.successfulMatches], ['Booking conversion', k.bookingConversionRate + '%'], ['Occupancy rate', k.occupancyRate + '%'], ['Monthly active users', k.monthlyActiveUsers], ['Pending listings', k.pendingListings], ['Open complaints', k.openComplaints]];
    body = `<div class="kpis">${K.map(([l, v]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join('')}</div><h2>Demand by city (booking requests)</h2><div class="card">${k.demandByCity.map((d) => `<div class="row between"><span>${esc(d.city)}</span><b>${d.requests}</b></div><div class="bar" style="margin-bottom:8px"><i style="width:${(d.requests / mx) * 100}%"></i></div>`).join('') || '<div class="muted">No requests yet</div>'}</div>`;
  } else if (tab === 'listings') {
    const ps = await api('GET', '/api/admin/properties');
    body = `<div class="card scroll"><table><tr><th>Property</th><th>Owner</th><th>Status</th><th>Rooms</th><th></th></tr>${ps.map((p) => `<tr><td><b>${esc(p.name)}</b><br><span class="muted">${esc(p.location)}, ${esc(p.city)}</span></td><td>${esc(p.owner)}</td><td>${statusTag(p.status)}</td><td>${p.roomCount}</td><td>${p.status !== 'approved' ? `<button class="btn sm ok" data-click="review" data-id="${p.id}" data-s="approved">Approve</button> ` : ''}${p.status !== 'rejected' ? `<button class="btn sm danger" data-click="review" data-id="${p.id}" data-s="rejected">Reject</button>` : ''}</td></tr>`).join('')}</table></div>`;
  } else if (tab === 'users') {
    const us = await api('GET', '/api/admin/users');
    body = `<div class="card scroll"><table><tr><th>Name</th><th>Role</th><th>Profile</th><th>Verified</th><th></th></tr>${us.map((u) => `<tr><td>${esc(u.name)}<br><span class="muted">${esc(u.email)}</span></td><td>${cap(u.role)}</td><td>${u.role === 'tenant' ? (u.profileComplete ? 'Complete' : 'Incomplete') : '—'}</td><td>${u.verified ? '<span class="tag ok">Yes</span>' : '<span class="tag warn">No</span>'}${u.blocked ? '<span class="tag bad">Blocked</span>' : ''}</td><td>${u.role === 'admin' ? '' : `<button class="btn sm ghost" data-click="verify" data-id="${u.id}" data-v="${!u.verified}">${u.verified ? 'Unverify' : 'Verify'}</button> <button class="btn sm ${u.blocked ? 'ok' : 'danger'}" data-click="block" data-id="${u.id}" data-v="${!u.blocked}">${u.blocked ? 'Unblock' : 'Block'}</button>`}</td></tr>`).join('')}</table></div>`;
  } else if (tab === 'complaints') {
    const cs = await api('GET', '/api/admin/complaints');
    body = cs.length ? cs.map((c) => `<div class="card"><div class="row between"><h3>${esc(c.subject)}</h3>${statusTag(c.status)}</div><div class="muted">By ${esc(c.user)}${c.property ? ' · ' + esc(c.property) : ''}</div><p>${esc(c.text)}</p>${c.status !== 'resolved' ? `<form class="f" data-act="resolve" data-id="${c.id}"><label class="full">Resolution note<input name="resolution" value="${esc(c.resolution)}"></label><div class="full row"><button class="btn sm ok" name="status" value="resolved" data-status="resolved">Mark resolved</button><button class="btn sm ghost" data-status="in_progress">In progress</button></div></form>` : `<div>Resolution: ${esc(c.resolution)}</div>`}</div>`).join('') : '<div class="empty">No complaints.</div>';
  } else {
    const am = await api('GET', '/api/amenities'); amenities = am;
    body = `<form class="card f" data-act="addAmenity"><label>Amenity name<input name="name" required maxlength="40"></label><label>Category<input name="category" placeholder="Facilities"></label><div><button class="btn">Add</button></div></form><div class="card">${am.map((a) => `<span class="tag brand">${esc(a.name)} <small>(${esc(a.category)})</small> <a href="#/admin" data-click="delAmenity" data-id="${a.id}" title="Remove">✕</a></span>`).join('')}</div>`;
  }
  $('#app').innerHTML = `<h1>Admin Dashboard</h1><div class="tabs">${[['overview', 'Overview & KPIs'], ['listings', 'Listings'], ['users', 'Users'], ['complaints', 'Complaints'], ['amenities', 'Amenities']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-click="adminTab" data-t="${k}">${l}</button>`).join('')}</div>${body}`;
}

// ---------- actions ----------
const refresh = () => route();
const formActions = {
  search: (f, d) => { state.filters = d; refresh(); },
  login: async (f, d) => { setSession(await api('POST', '/api/auth/login', d)); location.hash = me.role === 'admin' ? '#/admin' : me.role === 'owner' ? '#/owner' : '#/'; },
  register: async (f, d) => { setSession(await api('POST', '/api/auth/register', d)); toast('Account created'); location.hash = me.role === 'owner' ? '#/owner' : '#/profile'; },
  saveProfile: async (f, d) => { me = await api('PUT', '/api/me/profile', d); renderNav(); toast('Profile saved'); refresh(); },
  book: async (f, d) => { await api('POST', '/api/bookings', d); toast('Request sent to the owner'); location.hash = '#/bookings'; },
  complaint: async (f, d) => { await api('POST', '/api/complaints', d); toast('Complaint submitted'); refresh(); },
  addProperty: async (f, d) => { await api('POST', '/api/owner/properties', d); toast('Submitted for admin approval'); refresh(); },
  editProperty: async (f, d) => { await api('PUT', '/api/owner/properties/' + f.dataset.id, d); toast('Saved. Awaiting re-approval'); refresh(); },
  addRoom: async (f, d) => { await api('POST', `/api/owner/properties/${f.dataset.id}/rooms`, d); toast('Room added'); refresh(); },
  editRoom: async (f, d) => { await api('PUT', '/api/owner/rooms/' + f.dataset.id, d); toast('Room updated'); refresh(); },
  addAmenity: async (f, d) => { await api('POST', '/api/amenities', d); toast('Amenity added'); refresh(); },
  resolve: async (f, d, ev) => { const s = ev.submitter?.dataset.status || 'resolved'; await api('PATCH', '/api/admin/complaints/' + f.dataset.id, { status: s, resolution: d.resolution }); toast('Updated'); refresh(); },
};
const clickActions = {
  logout: () => logout(),
  clearFilters: () => { state.filters = {}; refresh(); },
  cancelBooking: async (b) => { if (confirm('Cancel this booking?')) { await api('PATCH', `/api/bookings/${b.id}/cancel`, {}); toast('Booking cancelled'); refresh(); } },
  decide: async (b) => { await api('PATCH', '/api/owner/bookings/' + b.id, { status: b.s }); toast('Request ' + b.s); refresh(); },
  moveOut: async (b) => { if (confirm('Mark this tenant as moved out?')) { await api('DELETE', `/api/owner/rooms/${b.room}/tenants/${b.user}`); toast('Tenant removed'); refresh(); } },
  delRoom: async (b) => { if (confirm('Delete this room?')) { await api('DELETE', '/api/owner/rooms/' + b.id); toast('Room deleted'); refresh(); } },
  ownerTab: (b) => { state.ownerTab = b.t; refresh(); },
  adminTab: (b) => { state.adminTab = b.t; refresh(); },
  review: async (b) => { await api('PATCH', '/api/admin/properties/' + b.id, { status: b.s }); toast('Listing ' + b.s); refresh(); },
  verify: async (b) => { await api('PATCH', '/api/admin/users/' + b.id, { verified: b.v === 'true' }); toast('User updated'); refresh(); },
  block: async (b) => { await api('PATCH', '/api/admin/users/' + b.id, { blocked: b.v === 'true' }); toast('User updated'); refresh(); },
  delAmenity: async (b) => { await api('DELETE', '/api/amenities/' + b.id); toast('Amenity removed'); refresh(); },
};
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('form[data-act]'); if (!f) return; e.preventDefault();
  try { await formActions[f.dataset.act](f, formObj(f), e); } catch (err) { toast(err.message, true); }
});
document.addEventListener('click', async (e) => {
  if (e.target.closest('#menuBtn')) return $('#navLinks').classList.toggle('open');
  const b = e.target.closest('[data-click]'); if (!b) return;
  if (b.tagName === 'A') e.preventDefault();
  try { await clickActions[b.dataset.click](b.dataset); } catch (err) { toast(err.message, true); }
});

// ---------- router ----------
async function route() {
  markActive();
  const [page, arg] = location.hash.replace(/^#\/?/, '').split('/');
  try {
    if (token && !me) { me = await api('GET', '/api/me'); renderNav(); }
    if (page === 'login') return viewAuth('login');
    if (page === 'register') return viewAuth('register');
    if (page === 'profile') return viewProfile();
    if (page === 'bookings') return await viewBookings();
    if (page === 'owner') return await viewOwner();
    if (page === 'admin') return await viewAdmin();
    if (page === 'room' && arg) return await viewRoom(arg);
    return await viewBrowse();
  } catch (err) { $('#app').innerHTML = `<div class="empty">${esc(err.message)}</div>`; }
}
window.addEventListener('hashchange', route);
(async () => { try { amenities = await api('GET', '/api/amenities'); } catch { /* offline */ } renderNav(); route(); })();
})();
