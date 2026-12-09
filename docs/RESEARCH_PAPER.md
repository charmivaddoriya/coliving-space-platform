# CoLive: A Web-Based Co-Living Platform with Lifestyle-Based Roommate Compatibility Scoring and Role-Based Property Management

**Author:** Charmi Vaddoriya, B.E., LJ University, Ahmedabad, India
**Project:** Unified Mentor × Nestaway – Co-Living Space Platform
**Code:** https://github.com/<your-username>/coliving-space-platform

## Abstract
Students and young professionals in Indian cities usually find shared housing through brokers, messaging groups and informal listings. This causes fake listings, poorly matched roommates, low trust and manual coordination between tenants and owners. This paper presents CoLive, a responsive web platform that centralizes shared-room discovery, scores roommate compatibility from lifestyle preferences, verifies users and listings through an admin workflow, and gives owners a dashboard for listings, requests and occupancy. We describe the requirements, the architecture, a transparent weighted-similarity compatibility model, the booking state machine and the security design. The system is validated with automated API tests and an end-to-end browser smoke test. We also state the limits of the current prototype and outline a plan for field evaluation.

**Keywords:** co-living, roommate matching, shared accommodation, role-based access control, REST API, web application

## 1. Introduction
Shared living is a common solution to high rents for students and early-career professionals. Existing discovery channels are fragmented: listings are unverified, rules and amenities are unclear, and roommate compatibility is left to chance. Three problems follow: (i) trust, because listings and people cannot be verified; (ii) fit, because lifestyle clashes such as sleep schedule, cleanliness or guests are the main source of shared-housing conflict; and (iii) operations, because owners coordinate bookings by phone. CoLive addresses these with one platform for three roles: tenant, owner and admin.

**Objectives.** (1) Digitize shared-accommodation discovery. (2) Enable roommate compatibility matching. (3) Improve safety through verification. (4) Simplify listing and booking for owners. (5) Provide occupancy and demand insights and a modular base for multi-city growth.

## 2. Related Work and Background
Roommate matching is related to the stable-matching problem introduced by Gale and Shapley (1962). CoLive does not need a two-sided stable assignment, because tenants choose rooms and owners approve requests; it instead ranks options by a similarity score. The use of similarity is motivated by the similarity–attraction idea in social psychology (Byrne, 1971). The backend follows REST principles (Fielding, 2000). Authentication uses signed bearer tokens in the style of JSON Web Tokens (RFC 7519) and memory-hard password hashing with scrypt (Percival, 2009). Usability goals follow Nielsen (1993) and security practice follows the OWASP Top 10.

## 3. Requirements
**Functional.** Tenants register, create a lifestyle profile, search by budget, location, room type, gender preference and amenities, view roommates and compatibility, send requests and track history. Owners add and edit properties and rooms, set availability, approve or reject requests and manage tenants. Admins manage users, approve listings, verify profiles, handle complaints and manage amenities.
**Non-functional.** Page load under 3 s; secure authentication and RBAC; simple mobile-first UI; modular multi-city architecture.
**Out of scope (Phase 1).** Native app, payment gateway, AI-based pricing.

## 4. System Design
### 4.1 Architecture
A three-layer design: (1) a static single-page client (HTML5, CSS3, JavaScript); (2) a REST API on Node.js with a router, validation, authentication and RBAC; (3) a repository layer (`store.js`) over JSON persistence, which can be replaced by MongoDB or PostgreSQL without changing route logic. The prototype has no third-party runtime dependencies, which reduces supply-chain risk and installation effort.

### 4.2 Data model
Core entities: Users, Properties, Rooms, Bookings, Amenities, Complaints, with roommate preferences stored in the user profile. A room stores capacity and an occupant list, so occupancy is derived rather than duplicated.

### 4.3 Roommate compatibility model
Each profile has seven lifestyle attributes. For attribute *k* the similarity *s_k* ∈ [0,1] is computed as follows: for 1–5 scales (cleanliness, noise) *s = 1 − |a − b| / 4*; for ordered categories (sleep: early/flexible/late; guests: never/sometimes/often; smoking and drinking: no/limited/yes) *s = 1 − |rank(a) − rank(b)| / 2*; for food habits *s* = 1 if equal, 0.8 if either is "anything", otherwise 0.4. The score is

*C(a, b) = 100 · Σ w_k s_k / Σ w_k*

over attributes both users have answered, with weights cleanliness 25, sleep 20, noise 15, guests 15, smoking 15, drinking 5, food 5. The weights reflect the assumption that cleanliness, sleep and smoking are the most frequent conflict sources in shared housing; they are design parameters, not empirically fitted values, and are configurable in `matching.js`. For a room, the score is the mean of *C* against all current occupants. The breakdown by factor is shown to the user so the score is explainable. Scores of 80+, 60–79, 40–59 and below 40 are labelled excellent, good, fair and low.

### 4.4 Booking workflow
A booking moves through *pending → approved | rejected*, and an approved booking can become *cancelled* (by the tenant) or *moved_out* (by the owner). Business rules enforced on the server: complete profile required; gender-restricted properties accept only matching tenants; no duplicate active requests; no request or approval when the room is full; approval and cancellation update occupancy atomically in the same request.

### 4.5 Trust and safety
Only admin-approved listings are visible; owner edits return a listing to *pending*. Admins verify users and owners; verified status is displayed on rooms, requests and roommate lists. Tenants and owners can file complaints that admins track to resolution. Admin accounts cannot be self-registered.

### 4.6 Security
Passwords are hashed with scrypt and a per-user salt; tokens are HMAC-SHA256 signed with an expiry; every protected route declares its allowed roles; inputs are validated and length-limited; authentication endpoints are rate limited; responses carry CSP, X-Frame-Options and X-Content-Type-Options headers; the client escapes all rendered user content. Transport encryption is provided by TLS at deployment.

## 5. Implementation
The client is a hash-routed single-page app with a mobile-first responsive layout. The API exposes about 30 endpoints grouped by role. KPIs required by the brief (registered users, profile completion rate, successful matches, booking conversion, occupancy, monthly active users) are computed on demand by one admin endpoint, together with demand by city. In the prototype a "successful match" is an approved booking with compatibility ≥ 70% (or a first tenant).

## 6. Evaluation
**Functional verification.** Six automated tests cover: the matching engine (identical profiles score 100 and opposite profiles score below 30); authentication, duplicate email handling, role escalation prevention and RBAC; browse filters and approval-only visibility; the complete booking lifecycle including gender, duplicate, profile and ownership rules and occupancy updates; listing approval and KPI computation; complaints and verification. All six pass. A headless-browser run exercised login, browsing, booking, owner approval, and every admin tab with no console errors.

**Limitations of the evaluation.** The tests use seeded demonstration data, not real users. No field study of match quality, conversion or load testing has been done, and no claims about those are made here.

## 7. Discussion and Limitations
- Compatibility depends on honest self-reporting; admin verification reduces but does not remove this risk.
- Weights are expert-set, not learned. With real outcome data (accepted matches, tenancy length, complaints) they could be fitted.
- JSON-file persistence suits a prototype only; production needs a database with transactions and backups.
- No identity-document verification, payments, reviews or notifications in Phase 1.

## 8. Future Work
Online rent payment and bill splitting; native mobile app; machine-learning roommate recommendation trained on tenancy outcomes; virtual tours; community chat and events; email/SMS notifications; a controlled pilot measuring match satisfaction and time-to-booking.

## 9. Conclusion
CoLive shows that the main pain points of informal shared-housing search – unverified listings, mismatched roommates and manual coordination – can be addressed in one lightweight web system with explainable compatibility scoring, an approval-based trust model and role-specific dashboards. The prototype meets the Phase-1 scope of the brief and provides a modular base for multi-city expansion.

## References
1. D. Gale and L. S. Shapley, "College Admissions and the Stability of Marriage," *The American Mathematical Monthly*, vol. 69, no. 1, pp. 9–15, 1962.
2. D. Byrne, *The Attraction Paradigm*. Academic Press, 1971.
3. J. Nielsen, *Usability Engineering*. Academic Press, 1993.
4. R. T. Fielding, "Architectural Styles and the Design of Network-based Software Architectures," Ph.D. dissertation, Univ. of California, Irvine, 2000.
5. C. Percival, "Stronger Key Derivation via Sequential Memory-Hard Functions," BSDCan, 2009.
6. M. Jones, J. Bradley and N. Sakimura, "JSON Web Token (JWT)," RFC 7519, IETF, 2015.
7. OWASP Foundation, "OWASP Top 10 Web Application Security Risks."
