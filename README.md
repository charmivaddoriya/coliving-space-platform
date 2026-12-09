# CoLive – Co-Living Space Platform
### Shared Living & Roommate Management System (Unified Mentor × Nestaway)

A web platform where students and working professionals can **discover shared rooms/apartments**, get a **roommate compatibility score**, and send **booking requests**, while owners manage listings and admins verify users, approve listings and handle complaints.

> Phase-1 scope per the project brief: responsive web app, listings, roommate matching, booking & move-in management. Out of scope: native app, payment gateway, AI pricing.

## Features
| Role | What they can do |
|---|---|
| **Tenant** | Register/login, lifestyle profile, search & filter (budget, location, room type, gender preference, amenities, move-in date), compatibility score with current roommates, send booking/join requests, track status, cancel, report issues |
| **Owner** | Dashboard, add/edit properties and rooms (type, rent, deposit, capacity, amenities, availability), approve/reject requests, manage current tenants, occupancy per property |
| **Admin** | KPI dashboard, approve/reject listings, verify/block users, resolve complaints, manage amenities & categories |

## Tech stack
- **Frontend:** HTML5, CSS3, JavaScript (mobile-first single-page app, no build step)
- **Backend:** Node.js (built-in `http` module with a small Express-style router), REST APIs
- **Database:** JSON-file store behind a repository layer (`server/lib/store.js`) – swappable for MongoDB/PostgreSQL (see `docs/PRD.md` §9)
- **Security:** scrypt password hashing, HMAC-signed bearer tokens, role-based access control, input validation, rate-limited auth, security headers
- **Zero npm dependencies** – only Node.js 18+ is needed

## Run locally
```bash
git clone https://github.com/<your-username>/coliving-space-platform.git
cd coliving-space-platform
npm start            # http://localhost:3000  (demo data is seeded on first run)
npm test             # 6 automated API tests
npm run seed         # reset demo data
```
Demo logins (password in brackets):
- Tenant `tenant@coliving.test` (`Tenant@123`)
- Owner `owner@coliving.test` (`Owner@123`)
- Admin `admin@coliving.test` (`Admin@123`)

Environment variables: `PORT` (default 3000), `JWT_SECRET` (set this in production), `SEED=off` to skip demo data.

## Deploy
Any Node host works (Render, Railway, AWS EC2/Elastic Beanstalk). Start command: `npm start`. Set `JWT_SECRET`. The static frontend is served by the same server.

## Project structure
```
server/
  index.js          HTTP server, static files, auth middleware, rate limit
  routes.js         All REST endpoints + validation + RBAC
  seed.js           Demo data
  lib/store.js      Persistence layer (JSON file)
  lib/auth.js       scrypt + signed tokens
  lib/matching.js   Roommate compatibility engine
public/             Responsive SPA (index.html, css/, js/app.js)
tests/api.test.js   Automated tests (node:test)
docs/               PRD, research paper, video script
```

## Roommate compatibility (how the score works)
Weighted similarity of lifestyle answers, 0–100: cleanliness 25, sleep schedule 20, noise 15, guests 15, smoking 15, drinking 5, food habits 5. For a room, the score is the average against all current occupants.

## API summary
`POST /api/auth/register|login` · `GET/PUT /api/me(/profile)` · `GET /api/rooms` (filters: `q, city, minRent, maxRent, type, gender, amenities, moveIn, sort`) · `GET /api/rooms/:id` · `POST /api/bookings` · `GET /api/bookings/mine` · `PATCH /api/bookings/:id/cancel` · `POST /api/complaints` · Owner: `/api/owner/properties`, `/api/owner/rooms/:id`, `/api/owner/bookings`, `/api/owner/tenants` · Admin: `/api/admin/users`, `/api/admin/properties`, `/api/admin/complaints`, `/api/admin/kpis`, `/api/amenities`

## KPIs tracked (admin dashboard)
Registered users · Profile completion rate · Successful roommate matches (approved with ≥70% compatibility) · Booking conversion rate · Occupancy rate · Monthly active users · Demand by city

## Future enhancements
Online rent payments & bill splitting · mobile app · AI-based roommate recommendations · virtual tours · community chat/events

## License
MIT
