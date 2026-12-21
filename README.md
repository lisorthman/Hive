# Hive

**Connecting people with purpose through hyperlocal volunteering.**

Hive is a community volunteering and event management platform that connects volunteers with Non-Governmental Organizations (NGOs). Volunteers discover nearby missions, check in on site, earn recognition, and build an impact history. NGOs run events, track attendance, gather feedback, and export impact reports. Admins verify organizations and maintain an audit trail for sensitive actions.

Repository: [github.com/lisorthman/Hive](https://github.com/lisorthman/Hive)

## Features

### Volunteers
- **Guest access** to browse missions and events before logging in
- Browse and filter events on a map (OpenStreetMap + Nominatim geocoding)
- Join missions or join a **waitlist** when events are full
- **Email verification** before first login (dev mode prints the link in the backend console)
- Profile with interests, skills, availability, and bio
- QR / code **check-in**, badges, **leaderboard**, and digital **impact resume** (limited to checked-in missions)
- **Reviews** (after verified attendance) and threaded **event discussions**
- **Impact Stories feed** — browse all stories, filter **My missions** or **Saved**, like, comment, save, and share
- Submit short **volunteer additions** on stories (NGO approves before they appear)
- Profile **activity timeline** for tagged stories and completed missions; control **tagging consent**
- **Crisis Hub** — opt in for emergency alerts, join crisis missions with safety acknowledgment, rapid check-in, resource pledges, and live situation updates

### NGOs
- Create and manage events with map-based location search, pin placement, and shift slot capacity caps
- Attendance management, check-in codes, and volunteer notifications (completed missions lock automatically)
- **Mission hub** per event (stats, discussion moderation context)
- Public **NGO profile** showing regular events and active emergency missions
- Volunteer feedback summary and separated active/completed events on the dashboard
- **Impact report export** (CSV or PDF): attendance, hours, ratings, and event list
- **Impact Stories** — publish after mission completion, tag checked-in volunteers (search + tag all), public or community visibility
- **Quick publish wizard** — generate draft and tag all eligible volunteers from mission hub
- **Crisis Hub** — launch emergency missions, broadcast targeted alerts, manage resource requests, partner NGOs, live updates, and post-crisis analytics

### Admins
- Filter pending NGOs and approve or reject registrations (document upload on register)
- **Audit log**: NGO status changes, admin comment deletions, and event deletions (who, what, when, SHA-256 payload hash)
- **Impact moderation queue** — review reported posts and comments (posts and comments)
- **Active Crises** — national oversight of ongoing emergency missions

### Crisis Hub

Hive Crisis Hub extends planned volunteering with **urgent disaster response** — floods, medical shortages, shelter needs, and more.

| Capability | Description |
|------------|-------------|
| Emergency missions | Verified NGOs publish urgent missions with disaster type, needs, and deployment mode |
| Crisis map | `/crisis` — active emergencies on a map with live update snippets |
| Volunteer opt-in | Profile → **Emergency availability** (radius, window, remote support) |
| Alerts | In-app notifications to matched, opted-in volunteers |
| Rapid check-in | One-tap deployment check-in on active crisis missions (no QR code) |
| Resources | NGOs post supply needs; volunteers pledge quantities |
| Live updates | Situation timeline on mission pages, public summary, and notifications to joined volunteers |
| Analytics | Response times, deployment rate, hours, and resource pledges |
| Partners | NGOs invite verified partners to collaborate on a crisis |

**Key routes:** `/crisis`, `/crisis/:eventId/summary`, `/ngo-crisis/create`, `/ngo-mission/:id` (command center)

**Demo accounts** (after `npm run seed:demo`, password `123456`):

| Role | Email |
|------|--------|
| NGO (crisis owner) | save@earth.org |
| NGO (partner) | redcross@demo.org |
| Volunteer (opted in) | alex@volunteer.com |

See [TESTING.md](./TESTING.md) → **Crisis Hub** sections for the full checklist.

### Impact Stories (testing)

```bash
cd backend && npm run seed:demo
```

| Role | Email | Password |
|------|--------|----------|
| Admin | admin@gmail.com | 123456 |
| NGO | save@earth.org | 123456 |
| Volunteer | alex@volunteer.com | 123456 |

Feed: `http://localhost:5173/impact-feed` — volunteers can use **My missions** for stories tied to their work.

**Full QA:** run `npm run seed:demo` in `backend`, then follow [TESTING.md](./TESTING.md).

## Tech stack

| Layer | Stack |
|-------|--------|
| Frontend | React 19, Vite, TypeScript, Tailwind CSS, Leaflet, React Router |
| Backend | Node.js, Express 5, Mongoose, JWT, Multer |
| Database | MongoDB |
| Maps | OpenStreetMap tiles, Nominatim (no API key required) |

## Project structure

```
Hive/
├── backend/          # REST API (port 5001 by default)
│   ├── controllers/
│   ├── models/
│   ├── routes/
│   ├── utils/
│   └── scripts/      # seed admin, seed events, etc.
└── frontend/         # Vite app (port 5173)
    └── src/
        ├── pages/
        ├── components/
        └── lib/      # API clients
```

## Getting started

### Prerequisites
- Node.js 22.12+
- npm
- MongoDB (local instance or [MongoDB Atlas](https://www.mongodb.com/atlas) URI)

### 1. Backend

```bash
cd backend
npm install
```

Create `backend/.env`:

```env
MONGO_URI=mongodb://127.0.0.1:27017/hive
JWT_SECRET=<base64-encoded random 32-byte key>
JWT_EXPIRE=1h
PORT=5001
NODE_ENV=development
FRONTEND_URL=http://localhost:5173
```

```bash
npm run dev
```

Optional — seed an admin user (adjust script if needed):

```bash
node scripts/seedAdmin.js
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite proxies API requests and uploads to the local backend. Use localhost for the browser so it accepts the Secure session cookies during development.

### Session setup and production

Use Node.js 22.12 or later. Generate the server signing key with:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Set the output only in protected backend configuration. Existing browser sessions must sign in again after deployment. The API caps JWTs at one hour regardless of the configured lifetime.

Build the frontend with `npm run build` in `frontend`. Start the backend with `NODE_ENV=production`, set `APP_ORIGIN` and `FRONTEND_URL` to the exact public HTTPS origin, and terminate TLS at the HTTPS reverse proxy. Express serves the built frontend and API from the same origin. The API test suite runs from `backend` with `npm test`.

## Main routes (UI)

| Path | Description |
|------|-------------|
| `/` | Landing |
| `/discovery` | Event map and list |
| `/event/:id` | Event detail, join/leave, reviews, discussion |
| `/dashboard` | Volunteer home |
| `/profile` | Volunteer profile |
| `/leaderboard` | Gamification leaderboard |
| `/resume` | Impact resume |
| `/ngo-dashboard` | NGO organization dashboard |
| `/ngo-create`, `/ngo-edit/:id` | Create or edit event |
| `/ngo-mission/:id` | NGO mission hub |
| `/ngo-attendance/:id` | Attendance management |
| `/ngo/:id` | Public NGO profile |
| `/impact-feed` | Impact Stories community feed |
| `/crisis` | Crisis Hub — active emergency map and missions |
| `/crisis/:eventId/summary` | Public crisis response summary |
| `/ngo-crisis/create` | Launch emergency / crisis mission |
| `/admin` | Admin dashboard and audit log |
| `/verify` | Email verification (`?token=...`) |

## API overview

| Prefix | Purpose |
|--------|---------|
| `/api/auth` | Register (with strict password rules), login, profile, email verification |
| `/api/events` | CRUD, join, leave, waitlist |
| `/api/attendance` | Check-in, stats, NGO attendance tools |
| `/api/reviews` | Event reviews and NGO summary |
| `/api/comments` | Threaded event discussion |
| `/api/notifications` | In-app notifications |
| `/api/ngos` | Public NGO profiles and events |
| `/api/reports` | NGO impact report (`GET /impact?format=csv\|pdf`) |
| `/api/impact-posts` | Impact Stories feed, publishing, engagement |
| `/api/crisis` | Crisis map, alerts, resources, updates, analytics, partners |
| `/api/admin` | NGO verification, audit logs |

All protected routes use `Authorization: Bearer <token>`.

## Development notes

- **Volunteer email verification**: After register or resend, copy the verification URL from the backend terminal when `NODE_ENV` is not `production`.
- **NGO registration**: Requires a verification document (PDF); admins approve via `/admin`.
- **Maps**: Respect [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/) for geocoding in production (rate limits, attribution).
- NGO verification documents are stored privately in `backend/private/ngo-documents` with random file names. They are **not** publicly served; admins view them through `GET /api/admin/ngos/:id/document` (admin JWT required, each view is written to the audit log). Only impact story photos are public, under `/uploads/impact`.
- If your database has NGOs created before this change (documents under `backend/uploads`), run `npm run migrate:ngo-docs` in `backend` once to move them into private storage.

## License

This project is developed as part of a Software Requirements Specification for community engagement.
