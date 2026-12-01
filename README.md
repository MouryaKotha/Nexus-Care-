# Nexus Care

AI-assisted healthcare platform: symptom checker, medical-text simplifier, wellness mentor, doctor directory with
appointment booking and a doctor console, telemedicine requests, pharmacy, health vault, family care sync,
blood-donor network, medication reminders with escalation, and a moderated community.

* **Frontend:** static HTML + Tailwind (CDN) + vanilla JS, served by the Express server (`src/js`, `src/styles`).
* **Backend:** Node.js ≥ 20.19, Express 5, MongoDB (Mongoose 9), Zod validation, Pino logging.
* **AI:** Google Gemini (server-side only - the API key never reaches the browser).

> This application provides general information only. It is not a substitute for professional medical advice, diagnosis or treatment.
> In an emergency call your local emergency number (India: **112** / ambulance **108**).

---

## Quick start (development)

```bash
npm install
cp .env.example .env        # then edit - see "Environment variables"
npm run dev                 # http://localhost:5000
```

With no `MONGODB_URI` (or an unreachable one) **development mode only** starts an in-memory MongoDB, seeds a demo
patient (`demo@nexuscare.com` / `Password123`), the doctor catalogue and the pharmacy catalogue.
Data is lost on restart. This fallback is disabled in production.

Open **http://localhost:5000** (the server serves the site and the API on the same origin).
If you serve the HTML from another dev server, set `<meta name="nexus-api-base" content="http://localhost:5000">`
or `localStorage.nexus_api_base`, and add that origin to `CLIENT_ORIGIN`.

### Useful commands

| Command | What it does |
|---|---|
| `npm start` | Production start (refuses to start with missing/placeholder secrets) |
| `npm run dev` | Start with file watching |
| `npm test` | Unit + integration tests (needs MongoDB, see below) |
| `npm run test:unit` | Tests that need no database |
| `npm run lint` | ESLint |
| `ADMIN_EMAIL=… ADMIN_PASSWORD=… npm run create-admin` | Create / promote an administrator |
| `npm run seed:doctors` / `npm run seed:pharmacy` | Insert the demo doctor catalogue / pharmacy catalogue into **your** database (manual, never automatic) |

### Tests

`npm test` runs ~90 tests. Integration tests need a MongoDB: by default `mongodb-memory-server` downloads a `mongod`
binary on first use; set `TEST_MONGODB_URI=mongodb://localhost:27017/` to use an existing server instead (a throw-away
database is created per test file). If no MongoDB is reachable the integration tests are **skipped** (and say so) - they never
silently pass. CI (`.github/workflows/ci.yml`) runs lint, all tests against a Mongo service container, an npm audit and a Docker build.

---

## Environment variables

Copy `.env.example` to `.env`. **Never commit `.env`.**

| Variable | Required | Description |
|---|---|---|
| `NODE_ENV` | | `development` (default), `production`, `test` |
| `PORT` | | Default `5000` |
| `MONGODB_URI` | prod | MongoDB connection string. Dev without it → in-memory DB |
| `JWT_SECRET` | prod | ≥ 32 random chars. `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_REFRESH_SECRET` | prod | ≥ 32 random chars, **different** from `JWT_SECRET` |
| `GEMINI_API_KEY` | prod | Google AI Studio key (free tier available) |
| `CLIENT_ORIGIN` | prod | Comma-separated allowed browser origins (CORS) |
| `PUBLIC_URL` | | Base URL used in e-mail links (verify / reset) |
| `GOOGLE_CLIENT_ID` | | Enables "Continue with Google" (ID tokens are verified server-side). Hidden when unset |
| `EMAIL_HOST` `EMAIL_PORT` `EMAIL_USER` `EMAIL_PASS` `EMAIL_FROM` | | SMTP for verification/reset/notification e-mails (free options: Gmail app password, Brevo free tier, Mailtrap for testing) |
| `TWILIO_ACCOUNT_SID` `TWILIO_AUTH_TOKEN` `TWILIO_FROM` | | **Optional & paid.** Enables real SMS for medication escalations. Leave empty to disable |
| `GEMINI_MODEL`, `GEMINI_MAX_OUTPUT_TOKENS`, `GEMINI_TIMEOUT_MS`, `AI_MAX_INPUT_CHARS`, `AI_MAX_TRANSLATE_CHARS` | | AI limits (defaults 2048 tokens / 30 s / 2 000 / 8 000 chars) |
| `RATE_LIMIT_*` | | General (600), auth (20) and AI (40) requests per 15 minutes |
| `TRUST_PROXY` | | Number of reverse proxies in front of the app (default 1 in production) |
| `LOG_LEVEL`, `USE_MEMORY_DB`, `SEED_DEMO_DATA` | | See `.env.example` |

If the server cannot send e-mail/SMS it says so (`/api/health` shows `email: not_configured`, escalation responses return
`delivered: false`) instead of pretending a message was sent.

---

## Roles & access control

| Role | Can |
|---|---|
| **patient** (default) | Own appointments, records, orders, AI tools, community posts, blood donor/requests, create & manage a family |
| **doctor** | Registers as *pending*; appears in the public directory only after an admin **approves** them. Sees and confirms / declines / completes requests addressed to them, issues prescriptions, updates blood stock |
| **admin** | Approves doctors, moderates community posts, publishes articles, (de)activates users. Can **not** be self-assigned: use `npm run create-admin` |
| **family roles** (per family) | *Primary Guardian* (full control), *Caregiver* (health data + documents), *Viewer* (timeline only), *Emergency Contact* (emergency card only). Roles are checked against the **caller's** membership, never the target member's |

---

## Security overview

* One JWT implementation: 15-minute access tokens + rotating 7-day refresh tokens (only SHA-256 hashes stored; reuse revokes the session). The browser refreshes automatically (`nexusFetch`).
* bcrypt (cost 12), generic login errors, constant-time user probing defence, rate limits on auth and AI endpoints, helmet + CSP, strict CORS allow-list, 100 KB JSON limit.
* Zod validation on every write; whitelisted fields only (no mass assignment); NoSQL-operator and prototype-pollution stripping; regex input escaped.
* Server-side order pricing; prompt-injection fencing and input/output limits on all AI calls; rule-based **emergency keyword detection** (EN/HI/TE) that answers even when the AI is down.
* Output escaping everywhere user/AI text is rendered (`escapeHtml`, safe Markdown renderer).
* Static server only exposes the site assets (`*.html`, `src/js`, `src/styles`, `public`), never backend code or config.
* Central error handler: no stack traces or internals in responses; logs redact tokens/passwords.

**Reporting:** open a private security advisory on the repository.

---

## Deployment

### Docker

```bash
cp .env.example .env     # set JWT_SECRET, JWT_REFRESH_SECRET, GEMINI_API_KEY, CLIENT_ORIGIN, PUBLIC_URL, SMTP…
docker compose up -d --build
```

The compose file starts the app and a private MongoDB (not published to the host) and the image has a `/healthz` health check.
Put it behind HTTPS (reverse proxy / platform TLS) and set `TRUST_PROXY` to the number of proxies.

### Without Docker (any Node host)

Set the production variables, then `npm ci --omit=dev && npm start`. Use MongoDB Atlas (free tier) for `MONGODB_URI`.
Health endpoint: `GET /api/health` (HTTP 503 while the database is down).

### First-time production data

Nothing is seeded automatically in production. Create an administrator with `npm run create-admin`, and (optionally)
load the demo catalogues with `npm run seed:doctors` / `npm run seed:pharmacy` — doctors seeded this way are demo accounts with unusable passwords.

---

## API overview

`/api/auth` (register, login, google-login, refresh, logout, profile, verify-email, resend-verification, forgot/reset-password) ·
`/api/doctors` (+`/:id`, `/:id/slots`) · `/api/appointments` (book, list, `/:id/cancel|reschedule|confirm|reject|complete`, `/doctor/dashboard`) ·
`/api/admin` · `/api/ai` (symptom-check, mentor, meditranslate) · `/api/vault` · `/api/family` · `/api/caregiver` ·
`/api/blood` · `/api/community` · `/api/pharmacy` · `/api/wellness` · `/api/reviews` · `/api/blog` · `/api/notifications` ·
`/api/users` · `/api/consultation` · `/api/health` · `/api/config`

## Not included yet (planned, to be discussed first)

Online payments, built-in video calls, PWA/offline mode, automatic prescription image reading, real-time chat.

## License

ISC - see [LICENSE](LICENSE).
