# Product Requirements Document – CoLive Co-Living Space Platform

## 1. Overview
CoLive digitizes discovery of shared accommodation, matches compatible roommates, verifies profiles and simplifies owner-side management. Client brief: Unified Mentor × Nestaway.

## 2. Problem
Shared housing is found via brokers, WhatsApp groups and informal listings → fake/unverified listings, roommate mismatch, low trust and safety, poor visibility of rent/amenities/rules, manual tenant–owner coordination.

## 3. Goals
**Primary:** digitize discovery; roommate compatibility matching; safety via verification; simple listing/booking for owners.
**Secondary:** smart filters; occupancy and demand insights; multi-city scalability.

## 4. Personas
- **Aarav (student, 21):** tight budget, wants a compatible roommate near campus.
- **Meera (professional, 24):** safety first, women-only property, verified owner.
- **Ravi (owner):** wants fewer vacancies, less phone coordination.
- **Admin:** keeps the platform trustworthy.

## 5. Scope
In: responsive web app, listings, matching, profiles, booking & move-in. Out: native app, payment gateway, AI pricing.

## 6. Functional requirements (status: all implemented)
| ID | Requirement | Where |
|---|---|---|
| T1 | Register/login, personal lifestyle profile | `/api/auth/*`, `/api/me/profile` |
| T2 | Browse rooms; filter by budget, location, type, gender, amenities | `GET /api/rooms` |
| T3 | Property & roommate details, compatibility score | `GET /api/rooms/:id` |
| T4 | Booking/join requests, history, status, cancel | `/api/bookings*` |
| O1 | Dashboard; add/edit property, rooms, rent, deposit, capacity, amenities | `/api/owner/properties`, `/rooms` |
| O2 | Set availability dates; approve/reject requests; manage tenants | `/api/owner/bookings`, `/tenants` |
| A1 | Manage users/owners; verify profiles | `/api/admin/users` |
| A2 | Approve/reject listings | `/api/admin/properties` |
| A3 | Monitor complaints & disputes | `/api/admin/complaints` |
| A4 | Manage amenities & categories | `/api/amenities` |

## 7. Business rules
1. Only admin-approved listings are public; owner edits send a listing back to *pending*.
2. A tenant must complete the profile before requesting a room.
3. Gender-restricted properties accept only matching tenants.
4. No duplicate active requests for the same room; no requests when full.
5. Approval adds the tenant to the room and is blocked when capacity is reached; cancelling/moving out frees the bed.
6. Admin accounts cannot be self-registered.

## 8. Non-functional requirements
| Area | Target | How met |
|---|---|---|
| Performance | page < 3 s | no framework/bundle, tiny static assets, in-memory data |
| Security | secure auth, encrypted data, RBAC | scrypt hashes, signed tokens, role checks per route, validation, CSP headers, rate limiting; TLS at deployment |
| Usability | simple, intuitive, mobile-first | responsive CSS grid, minimal steps |
| Scalability | multi-city, modular | city is a first-class filter; routes/lib separated; store is replaceable |

## 9. Data model
`users(id, name, email, role, verified, profile{…})` · `properties(id, ownerId, name, city, location, genderPref, amenities[], rules, status)` · `rooms(id, propertyId, type, rent, deposit, capacity, availableFrom, occupants[])` · `bookings(id, userId, roomId, propertyId, status, score, moveInDate)` · `amenities(id, name, category)` · `complaints(id, userId, propertyId, subject, text, status, resolution)`

**Moving to MongoDB/PostgreSQL:** re-implement `all/get/where/insert/update/remove` in `server/lib/store.js` with async calls (Mongoose collections or SQL tables with the same names); route logic stays unchanged apart from `await`.

## 10. User flow
Visit → register → complete profile → search/filter → view details → check compatibility → send request → owner approves/rejects → confirmation in My Bookings.

## 11. KPIs
Registered users; profile completion rate; successful matches; booking conversion; occupancy; MAU. All computed in `GET /api/admin/kpis`.

## 12. Assumptions & constraints
Owners provide accurate details and users answer honestly (mitigated by admin verification); fixed timeline; Phase-1 feature set; limited budget (hence zero-dependency stack).

## 13. Testing
`npm test` runs 6 automated tests: matching engine, auth/RBAC, browse filters, full booking lifecycle, listing approval, complaints/verification. Frontend flows were smoke-tested end-to-end in a headless browser with no console errors.

## 14. Roadmap
Payments & split bills → mobile app → ML recommendations → virtual tours → community chat.
