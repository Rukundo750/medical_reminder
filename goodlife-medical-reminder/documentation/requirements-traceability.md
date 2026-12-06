# Requirements traceability

Maps each requirement of the SRS (v1.0) to where it is implemented and how it is verified.
Test references: **U** = unit tests (`npm test`), **A** = API integration tests (`npm run test:api`),
**M** = manual check in the browser.

## Functional requirements

| ID | Requirement | Implementation | Verified |
|---|---|---|---|
| FR-01 | Login/logout, username **or** email, role restriction, secure password storage, authorised resets | `controllers/authController.js` (bcrypt, session regeneration, login rate limit), `middlewares/auth.js` (`requireAuth`, `requireRole`), admin reset in `userController.resetPassword`, forced change of temporary passwords | A: valid/invalid login, role restriction, temp password flow |
| FR-02 | Admin manages staff/patient accounts, roles, activation | `controllers/userController.js`, `patientController.create`; Staff accounts page | A: deactivate → access lost immediately |
| FR-03 | Patient registration, contact info, profiles, search | `controllers/patientController.js`, `models/patientModel.js`; Patients pages | A: patient registration |
| FR-04 | Prescriptions with name, dosage, frequency, start/end, times, instructions, status | `controllers/prescriptionController.js`, `prescriptions` + `medication_schedules` tables | A: prescription creation, correct times stored |
| FR-05 | Generate/send dose reminders, record attempts, acknowledge, patient-reported status, overdue identification without assuming a missed dose | `services/reminderService.js`, `reminderController.respond`, `displayStatus()` → "Not confirmed" | U: unconfirmed ≠ missed; A: reminder generated, response saved |
| FR-06 | Schedule/update/cancel appointments; reminders before appointment | `controllers/appointmentController.js`; settings `appointment_reminder_hours` | A: appointment saved, reminder sent, cancelled → no reminder |
| FR-07 | Refill info, supply, expected dates, reminders, pharmacist updates, completion | `controllers/refillController.js` (date entered or calculated from supply days; next refill on completion) | A: refill reminder, completion + next refill |
| FR-08 | Simulated SMS, email, in-app; patient id, type, message, schedule, status, created date | `services/notificationService.js`, `notifications` table, `[SIMULATED SMS - not actually sent]` prefix | U: SMS label; A: every attempt has status |
| FR-09 | Patient dashboard | `dashboardController.patientDashboard`, `views/dashboard.js` | M |
| FR-10 | Doctor dashboard | `dashboardController.doctorDashboard` | M |
| FR-11 | Pharmacist dashboard (incl. prescriptions requiring review) | `dashboardController.pharmacistDashboard`, `prescriptionModel.needingRefillReview` | M |
| FR-12 | Administrator dashboard | `dashboardController.adminDashboard` | M |
| FR-13 | Reminder, appointment, refill, notification and activity history | List pages with date/status filters and **CSV export**; `/admin/activity-logs` | M |

## Business rules (SRS §5)

| # | Rule | Enforcement |
|---|---|---|
| 1–2 | Valid account and role required | `requireAuth`; `users.role` is `NOT NULL ENUM` |
| 3 | Patients see only their own records | `accessService.listScope` / `assertCanViewPatient`; patient-scoped queries |
| 4 | Doctors act within their authorisation | Doctors only see/manage patients assigned to them (`patients.assigned_doctor_id`) |
| 5 | Pharmacists manage refills | `PUT/PATCH /refills/*` restricted to pharmacist role |
| 6 | Only authorised doctors change prescriptions | Prescription create/update/status routes are doctor-only **and** require the assigned doctor; pharmacists cannot change dosage |
| 7 | Valid dates and times | `validators/` + `utils/datetime.js` reject impossible dates; appointments must be in the future |
| 8 | Cancelled appointments generate no active reminders | Pending reminders removed on cancel; source re-checked at dispatch |
| 9 | Completed/discontinued prescriptions generate no new reminders | Generation only reads `status = 'active'`; pending reminders removed on status change |
| 10 | No duplicate reminders | Unique key `uq_reminder_event` + atomic claim (`status pending → processing`) |
| 11 | Every notification attempt has a status | `notifications.status` NOT NULL (`sent` / `failed` / `skipped`) with `error_message` |
| 12 | Simulated notifications are distinguishable | SMS text prefix, `is_simulated` flag, "SIMULATED" badge in the notification log |

## Non-functional requirements (SRS §4)

| Area | How it is met |
|---|---|
| Security | bcrypt hashing; RBAC; express-validator on every input; parameterised SQL only; XSS: auto-escaping HTML templates and a strict Content-Security-Policy (no inline scripts, no third-party origins); httpOnly + SameSite=strict session cookies stored in MySQL; login rate limiting; `Cache-Control: no-store` on the API; activity log never stores passwords |
| Performance | Indexed queries (see `schema.sql`); dashboards load in ~10–20 ms on the demo data |
| Usability | Bootstrap 5 responsive layout (tested at 390 px wide), role-specific navigation, field-level validation messages |
| Reliability | Duplicate prevention, recorded failures, transactions for multi-table writes, central error handler, `npm run db:backup` |
| Maintainability | Layered folders (routes → controllers → services → models), configuration in `.env` |
| Compatibility | Standard ES2020 + Bootstrap 5 (Chrome, Edge, Firefox) |
| Time zone (§9) | All times stored and shown in `APP_TIMEZONE`; MySQL session time zone set to match |

## Design decisions not stated in the SRS

* **Doctor–patient assignment.** "Assigned patient information" is implemented as one assigned
  doctor per patient, set by the administrator.
* **Temporary passwords.** The SRS leaves "account access information" to the prototype; the
  administrator sees a one-time temporary password, and the user must change it at first sign-in.
* **Late dose reminders.** A dose reminder that could not be sent within the grace period
  (default 120 min, e.g. server was off) is marked *expired* instead of being sent late.
* **Short-notice events.** If an appointment is booked after its reminder times have passed,
  exactly one reminder is sent immediately.
