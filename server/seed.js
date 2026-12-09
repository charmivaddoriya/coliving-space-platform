'use strict';
// Demo data. Run automatically on first start, or `npm run seed` to reset.
const db = require('./lib/store');
const { hashPassword } = require('./lib/auth');

function run() {
  const A = ['WiFi', 'AC', 'Washing Machine', 'Meals Included', 'Parking', 'Power Backup', 'Geyser', 'Housekeeping', 'Gym', 'CCTV Security', 'Furnished', 'Attached Bathroom'];
  A.forEach((n) => db.insert('amenities', { name: n, category: ['Meals Included'].includes(n) ? 'Food' : ['CCTV Security'].includes(n) ? 'Safety' : 'Facilities' }));
  const now = new Date().toISOString();
  const mk = (name, email, pw, role, extra = {}) => db.insert('users', { name, email, passwordHash: hashPassword(pw), role, verified: true, phone: '9' + String(Math.floor(Math.random() * 1e9)).padStart(9, '0'), profile: {}, lastActive: now, ...extra });
  const prof = (gender, age, occupation, sleep, cleanliness, noise, guests, smoking, drinking, diet, budget, city, bio) => ({ gender, age, occupation, sleep, cleanliness, noise, guests, smoking, drinking, diet, budget, city, bio });

  mk('Platform Admin', 'admin@coliving.test', 'Admin@123', 'admin');
  const owner = mk('Ravi Patel', 'owner@coliving.test', 'Owner@123', 'owner');
  const owner2 = mk('Neha Shah', 'owner2@coliving.test', 'Owner@123', 'owner');
  const t1 = mk('Aarav Mehta', 'tenant@coliving.test', 'Tenant@123', 'tenant', { profile: prof('male', 21, 'student', 'late', 3, 3, 'sometimes', 'no', 'social', 'any', 8000, 'Ahmedabad', 'CS student who loves cricket and late-night coding.') });
  const t2 = mk('Karan Joshi', 'karan@coliving.test', 'Tenant@123', 'tenant', { profile: prof('male', 23, 'professional', 'early', 5, 2, 'never', 'no', 'no', 'veg', 9000, 'Ahmedabad', 'Software engineer, early riser, tidy.') });
  const t3 = mk('Meera Desai', 'meera@coliving.test', 'Tenant@123', 'tenant', { profile: prof('female', 22, 'student', 'flexible', 4, 3, 'sometimes', 'no', 'no', 'veg', 7500, 'Surat', 'MBA student, loves cooking.') });
  mk('Dev Trivedi', 'dev@coliving.test', 'Tenant@123', 'tenant', { verified: false, profile: {} });

  const p1 = db.insert('properties', { ownerId: owner.id, status: 'approved', name: 'Sunrise Co-Living', city: 'Ahmedabad', location: 'Navrangpura, near LJ University', genderPref: 'male', amenities: ['WiFi', 'AC', 'Washing Machine', 'Meals Included', 'CCTV Security', 'Power Backup'], description: 'Bright 3BHK shared by students and young professionals. 5 minutes from the campus.', rules: 'No smoking indoors. Guests allowed until 10 PM. Quiet hours 11 PM - 6 AM.' });
  const p2 = db.insert('properties', { ownerId: owner.id, status: 'approved', name: 'Lakeview Girls Residency', city: 'Surat', location: 'Vesu, Surat', genderPref: 'female', amenities: ['WiFi', 'Geyser', 'Housekeeping', 'Furnished', 'CCTV Security', 'Meals Included'], description: 'Safe, secure women-only residency with housekeeping and meals.', rules: 'ID card mandatory. No overnight guests.' });
  const p3 = db.insert('properties', { ownerId: owner2.id, status: 'approved', name: 'Urban Nest Apartments', city: 'Pune', location: 'Hinjewadi Phase 1', genderPref: 'any', amenities: ['WiFi', 'AC', 'Gym', 'Parking', 'Power Backup', 'Attached Bathroom'], description: 'Modern 2BHK flats for working professionals near the IT park.', rules: 'No loud music after 10 PM.' });
  db.insert('properties', { ownerId: owner2.id, status: 'pending', name: 'Green Park Hostel', city: 'Ahmedabad', location: 'Satellite', genderPref: 'any', amenities: ['WiFi'], description: 'Awaiting admin approval.', rules: '' });

  const today = now.slice(0, 10);
  const roomA = db.insert('rooms', { propertyId: p1.id, type: 'shared', label: 'Room A (3-sharing)', rent: 6500, deposit: 10000, capacity: 3, availableFrom: today, occupants: [t2.id] });
  db.insert('rooms', { propertyId: p1.id, type: 'private', label: 'Room B (single)', rent: 11000, deposit: 15000, capacity: 1, availableFrom: today, occupants: [] });
  db.insert('rooms', { propertyId: p2.id, type: 'shared', label: 'Twin sharing', rent: 7000, deposit: 8000, capacity: 2, availableFrom: today, occupants: [t3.id] });
  db.insert('rooms', { propertyId: p3.id, type: 'shared', label: 'Master bedroom (2-sharing)', rent: 12000, deposit: 20000, capacity: 2, availableFrom: today, occupants: [] });
  db.insert('rooms', { propertyId: p3.id, type: 'private', label: 'Single room', rent: 16000, deposit: 25000, capacity: 1, availableFrom: today, occupants: [] });
  db.insert('bookings', { userId: t2.id, roomId: roomA.id, propertyId: p1.id, status: 'approved', message: 'Looking for a quiet place.', moveInDate: today, score: null });
  db.insert('complaints', { userId: t1.id, propertyId: p1.id, subject: 'Listing photos outdated', text: 'The kitchen shown in the listing looks different on visit.', status: 'open', resolution: '' });
  return { admin: 'admin@coliving.test / Admin@123', owner: 'owner@coliving.test / Owner@123', tenant: 'tenant@coliving.test / Tenant@123' };
}

module.exports = { run };
if (require.main === module) {
  db.load(); db.reset();
  console.log('Seeded. Demo logins:', run());
}
