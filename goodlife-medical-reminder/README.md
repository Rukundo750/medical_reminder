# GoodLife Clinics – Smart Medical Reminder System

Academic prototype built to the project SRS (v1.0, December 2026). It helps patients keep to
medication schedules, clinic appointments and prescription refills, and lets clinic staff manage
those records. **All data is fictional; SMS delivery is simulated.**

| Layer | Technology |
|---|---|
| Presentation | HTML, CSS, Bootstrap 5, vanilla JavaScript (no build step) |
| Application | Node.js 18+, Express 5, express-session, node-cron, nodemailer |
| Data | MySQL 8 / MariaDB 10.4+ via `mysql2` |

## Quick start (Windows + XAMPP)

1. **Start MySQL** – open the XAMPP Control Panel and click *Start* next to MySQL.
2. **Configure** – in `backend/`, copy `.env.example` to `.env` and set `SESSION_SECRET`
   to a long random string. The defaults match XAMPP (user `root`, no password).
3. **Install and create the database**
   ```
   cd backend
   npm install
   npm run db:setup        # creates goodlife_medical_reminder + demo data (drops existing tables!)
   ```
4. **Run**
   ```
   npm start               # or: npm run dev  (restarts on file changes)
   ```
5. Open **http://localhost:5000** and sign in with a demo account.

### Demo accounts (password `Password@123`)

| Role | Username | Notes |
|---|---|---|
| Administrator | `admin` | |
| Doctor | `dr.mugisha` | assigned to John Doe and Alice Smith |
| Doctor | `dr.uwase` | assigned to Brian Kamali |
| Pharmacist | `pharm.keza` | |
| Patient | `jdoe`, `asmith`, `bkamali` | |

Accounts created inside the app get a **temporary password** (shown once to the administrator)
that must be changed at first sign-in.

## How reminders work

The scheduler (`backend/jobs/reminderJob.js`, every minute by default) runs one cycle:

1. **Generate** reminder rows for upcoming events: medication doses for today and tomorrow, and
   appointments and refills inside their reminder windows (*System settings*: by default 24 h and
   2 h before an appointment, and 3 days before plus on the day of a refill, at 09:00).
2. **Dispatch** each due reminder: re-check that its source is still valid (not cancelled,
   discontinued or completed), then deliver it as an in-app notification, a **simulated SMS**
   (printed to the server console and clearly labelled) and an email (only if SMTP is configured,
   otherwise recorded as *skipped*). Every attempt is stored in `notifications` with a status.

A unique key on `reminders(reminder_type, reference_id, scheduled_for)` guarantees an event is
never reminded twice. Patients confirm dose reminders as *Taken* / *Not taken*. An unanswered
reminder is shown to staff as **"Not confirmed"**, never as a missed dose.

Administrators can trigger a cycle on demand from **System settings → Run scheduler now**
(useful in a demonstration).

## Tests

```
cd backend
npm test            # unit tests (no database needed)
npm run test:api    # API integration tests for the SRS §10 test table
                    # (server must be running on the demo database; adds test records)
```

Reset the demo data at any time with `npm run db:setup`.

## Other commands

| Command | Purpose |
|---|---|
| `npm run db:setup -- --no-seed` | create empty tables only |
| `npm run db:backup` | dump the database to `database/backups/` (set `MYSQLDUMP_PATH=C:/xampp/mysql/bin/mysqldump.exe` in `.env` if needed) |

## Email (optional)

Fill in `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` in `backend/.env`. A free test
inbox such as Mailtrap or Ethereal is recommended. Do not use real patient addresses.

## Project structure

```
backend/
  app.js, server.js        Express app (security headers, sessions, static frontend) and startup
  config/                  environment + MySQL pool
  routes/api.js            all REST endpoints with role checks
  middlewares/             auth/RBAC, validation, error handling
  validators/              input validation rules (express-validator)
  controllers/             request handling / business rules per resource
  services/                reminder engine, notifications, access rules, settings, activity log
  models/                  SQL (parameterised queries only)
  jobs/reminderJob.js      background scheduler
  templates/messages.js    reminder message texts
  scripts/                 db-setup, db-backup
  tests/                   unit + API integration tests
database/                  schema.sql, seed.sql, migrations/, backups/
frontend/public/           index.html (sign-in), app.html (app shell), css/, js/, vendor/ (Bootstrap)
documentation/             requirements traceability
```

See [documentation/requirements-traceability.md](documentation/requirements-traceability.md) for
how each SRS requirement is implemented.
