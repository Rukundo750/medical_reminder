-- =====================================================================
-- GoodLife Clinics - Smart Medical Reminder System
-- Database schema (MySQL 8 / MariaDB 10.4+)
-- SRS section 7: database name goodlife_medical_reminder
--
-- Date/time convention: all DATETIME values are stored in the clinic's
-- local time zone (APP_TIMEZONE in backend/.env). See SRS section 9.
-- =====================================================================

CREATE DATABASE IF NOT EXISTS goodlife_medical_reminder
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE goodlife_medical_reminder;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS reminders;
DROP TABLE IF EXISTS prescription_refills;
DROP TABLE IF EXISTS appointments;
DROP TABLE IF EXISTS medication_schedules;
DROP TABLE IF EXISTS prescriptions;
DROP TABLE IF EXISTS medications;
DROP TABLE IF EXISTS patients;
DROP TABLE IF EXISTS doctors;
DROP TABLE IF EXISTS pharmacists;
DROP TABLE IF EXISTS activity_logs;
DROP TABLE IF EXISTS system_settings;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS schema_migrations;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- users: login credentials and roles (FR-01, FR-02)
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id                    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username              VARCHAR(50)  NOT NULL,
  email                 VARCHAR(150) NOT NULL,
  password_hash         VARCHAR(255) NOT NULL,
  role                  ENUM('admin','doctor','pharmacist','patient') NOT NULL,
  first_name            VARCHAR(80)  NOT NULL,
  last_name             VARCHAR(80)  NOT NULL,
  phone                 VARCHAR(30)  NULL,
  language              ENUM('en','rw','fr','sw') NOT NULL DEFAULT 'en',
  theme                 ENUM('system','light','dark') NOT NULL DEFAULT 'system',
  is_active             TINYINT(1)   NOT NULL DEFAULT 1,
  must_change_password  TINYINT(1)   NOT NULL DEFAULT 0,
  last_login_at         DATETIME     NULL,
  first_login_at        DATETIME     NULL,
  onboarding_completed_at DATETIME   NULL,
  welcome_email_sent_at DATETIME     NULL,
  self_registered       TINYINT(1)   NOT NULL DEFAULT 0,
  created_at            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role (role)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- doctors / pharmacists: staff profiles linked 1:1 to users
-- ---------------------------------------------------------------------
CREATE TABLE doctors (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id          INT UNSIGNED NOT NULL,
  specialization   VARCHAR(100) NULL,
  license_number   VARCHAR(50)  NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_doctors_user (user_id),
  CONSTRAINT fk_doctors_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE pharmacists (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id          INT UNSIGNED NOT NULL,
  license_number   VARCHAR(50)  NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pharmacists_user (user_id),
  CONSTRAINT fk_pharmacists_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- patients: patient profile (FR-03). assigned_doctor_id limits which
-- doctor may see the record (SRS 2.2 "assigned patient information").
-- ---------------------------------------------------------------------
CREATE TABLE patients (
  id                        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id                   INT UNSIGNED NOT NULL,
  patient_number            VARCHAR(20)  NOT NULL,
  date_of_birth             DATE         NULL,
  gender                    ENUM('male','female','other') NULL,
  address                   VARCHAR(255) NULL,
  emergency_contact_name    VARCHAR(120) NULL,
  emergency_contact_phone   VARCHAR(30)  NULL,
  assigned_doctor_id        INT UNSIGNED NULL,
  notify_sms                TINYINT(1)   NOT NULL DEFAULT 1,
  notify_email              TINYINT(1)   NOT NULL DEFAULT 1,
  created_at                DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_patients_user (user_id),
  UNIQUE KEY uq_patients_number (patient_number),
  KEY idx_patients_doctor (assigned_doctor_id),
  CONSTRAINT fk_patients_user   FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_patients_doctor FOREIGN KEY (assigned_doctor_id) REFERENCES doctors(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- medications: reference catalogue; availability kept by pharmacists
-- ---------------------------------------------------------------------
CREATE TABLE medications (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name             VARCHAR(120) NOT NULL,
  generic_name     VARCHAR(120) NULL,
  form             VARCHAR(50)  NULL,          -- tablet, capsule, syrup...
  strength         VARCHAR(50)  NULL,          -- e.g. 500 mg
  description      TEXT         NULL,
  stock_quantity   INT UNSIGNED NULL,
  is_available     TINYINT(1)   NOT NULL DEFAULT 1,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_medications_name_strength (name, strength)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- prescriptions: medication prescribed to a patient (FR-04)
-- ---------------------------------------------------------------------
CREATE TABLE prescriptions (
  id                    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id            INT UNSIGNED NOT NULL,
  doctor_id             INT UNSIGNED NOT NULL,
  medication_id         INT UNSIGNED NOT NULL,
  dosage                VARCHAR(100) NOT NULL,   -- e.g. "1 tablet (500 mg)"
  frequency             VARCHAR(100) NOT NULL,   -- e.g. "Twice daily"
  start_date            DATE NOT NULL,
  end_date              DATE NULL,
  instructions          TEXT NULL,               -- additional instructions
  quantity_prescribed   INT UNSIGNED NULL,
  refills_allowed       INT UNSIGNED NOT NULL DEFAULT 0,
  status                ENUM('active','on_hold','completed','discontinued') NOT NULL DEFAULT 'active',
  created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_prescriptions_patient (patient_id),
  KEY idx_prescriptions_doctor (doctor_id),
  KEY idx_prescriptions_status (status),
  CONSTRAINT fk_prescriptions_patient    FOREIGN KEY (patient_id)    REFERENCES patients(id),
  CONSTRAINT fk_prescriptions_doctor     FOREIGN KEY (doctor_id)     REFERENCES doctors(id),
  CONSTRAINT fk_prescriptions_medication FOREIGN KEY (medication_id) REFERENCES medications(id),
  CONSTRAINT chk_prescription_dates CHECK (end_date IS NULL OR end_date >= start_date)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- medication_schedules: prescribed dose times of day (FR-04/FR-05)
-- ---------------------------------------------------------------------
CREATE TABLE medication_schedules (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  prescription_id   INT UNSIGNED NOT NULL,
  dose_time         TIME NOT NULL,
  is_active         TINYINT(1) NOT NULL DEFAULT 1,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_schedule_time (prescription_id, dose_time),
  CONSTRAINT fk_schedules_prescription FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- appointments (FR-06)
-- ---------------------------------------------------------------------
CREATE TABLE appointments (
  id                     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id             INT UNSIGNED NOT NULL,
  doctor_id              INT UNSIGNED NOT NULL,
  appointment_datetime   DATETIME NOT NULL,
  reason                 VARCHAR(255) NOT NULL,
  notes                  TEXT NULL,
  status                 ENUM('scheduled','completed','cancelled') NOT NULL DEFAULT 'scheduled',
  cancellation_reason    VARCHAR(255) NULL,
  created_by             INT UNSIGNED NULL,
  created_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_appointments_patient (patient_id),
  KEY idx_appointments_doctor (doctor_id),
  KEY idx_appointments_when (status, appointment_datetime),
  CONSTRAINT fk_appointments_patient FOREIGN KEY (patient_id) REFERENCES patients(id),
  CONSTRAINT fk_appointments_doctor  FOREIGN KEY (doctor_id)  REFERENCES doctors(id),
  CONSTRAINT fk_appointments_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- prescription_refills (FR-07)
-- ---------------------------------------------------------------------
CREATE TABLE prescription_refills (
  id                     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  prescription_id        INT UNSIGNED NOT NULL,
  expected_refill_date   DATE NOT NULL,
  supply_days            INT UNSIGNED NULL,       -- medication supply information
  quantity_dispensed     INT UNSIGNED NULL,
  status                 ENUM('pending','completed','cancelled') NOT NULL DEFAULT 'pending',
  completed_at           DATETIME NULL,
  recorded_by            INT UNSIGNED NULL,       -- user who last updated (pharmacist)
  notes                  TEXT NULL,
  created_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_refills_prescription (prescription_id),
  KEY idx_refills_due (status, expected_refill_date),
  CONSTRAINT fk_refills_prescription FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE,
  CONSTRAINT fk_refills_recorder     FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- reminders: one row per scheduled event (FR-05, FR-06, FR-07, SRS 9)
-- uq_reminder_event enforces business rule 10: a reminder is never
-- generated twice for the same scheduled event.
-- reference_id points to medication_schedules / appointments /
-- prescription_refills depending on reminder_type.
-- ---------------------------------------------------------------------
CREATE TABLE reminders (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id         INT UNSIGNED NOT NULL,
  reminder_type      ENUM('medication','appointment','refill') NOT NULL,
  reference_id       INT UNSIGNED NOT NULL,
  scheduled_for      DATETIME NOT NULL,
  title              VARCHAR(150) NOT NULL,
  message            TEXT NOT NULL,
  status             ENUM('pending','processing','sent','failed','cancelled','expired') NOT NULL DEFAULT 'pending',
  patient_response   ENUM('acknowledged','taken','not_taken') NULL,
  responded_at       DATETIME NULL,
  sent_at            DATETIME NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reminder_event (reminder_type, reference_id, scheduled_for),
  KEY idx_reminders_due (status, scheduled_for),
  KEY idx_reminders_patient (patient_id, scheduled_for),
  CONSTRAINT fk_reminders_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- notifications: every delivery attempt per channel (FR-08, rule 11)
-- ---------------------------------------------------------------------
CREATE TABLE notifications (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reminder_id         INT UNSIGNED NULL,
  patient_id          INT UNSIGNED NULL,
  user_id             INT UNSIGNED NULL,
  channel             ENUM('sms','email','in_app') NOT NULL,
  notification_type   ENUM('medication','appointment','refill','system','account') NOT NULL,
  recipient           VARCHAR(150) NULL,
  subject             VARCHAR(200) NULL,
  message             TEXT NOT NULL,
  is_simulated        TINYINT(1) NOT NULL DEFAULT 0,
  status              ENUM('pending','sent','failed','skipped') NOT NULL DEFAULT 'pending',
  error_message       VARCHAR(500) NULL,
  provider_message_id VARCHAR(255) NULL,
  scheduled_for       DATETIME NULL,
  sent_at             DATETIME NULL,
  read_at             DATETIME NULL,
  created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notifications_patient (patient_id, channel, read_at),
  KEY idx_notifications_reminder (reminder_id),
  KEY idx_notifications_status (status),
  KEY idx_notifications_user (user_id),
  CONSTRAINT fk_notifications_user     FOREIGN KEY (user_id)     REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_notifications_reminder FOREIGN KEY (reminder_id) REFERENCES reminders(id) ON DELETE SET NULL,
  CONSTRAINT fk_notifications_patient  FOREIGN KEY (patient_id)  REFERENCES patients(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- activity_logs: audit trail (FR-13, SRS 4.1). Never store passwords.
-- ---------------------------------------------------------------------
CREATE TABLE activity_logs (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id       INT UNSIGNED NULL,
  action        VARCHAR(80)  NOT NULL,
  entity_type   VARCHAR(50)  NULL,
  entity_id     INT UNSIGNED NULL,
  details       VARCHAR(1000) NULL,
  ip_address    VARCHAR(45)  NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_logs_user (user_id),
  KEY idx_logs_created (created_at),
  CONSTRAINT fk_logs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- system_settings: admin-managed configuration (SRS 2.1)
-- ---------------------------------------------------------------------
CREATE TABLE system_settings (
  setting_key     VARCHAR(80)  PRIMARY KEY,
  setting_value   VARCHAR(255) NOT NULL,
  description     VARCHAR(255) NULL,
  updated_by      INT UNSIGNED NULL,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_settings_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT INTO system_settings (setting_key, setting_value, description) VALUES
  ('appointment_reminder_hours', '24,2',  'Hours before an appointment to send reminders (comma separated)'),
  ('refill_reminder_days',       '3,0',   'Days before the expected refill date to send reminders (comma separated)'),
  ('refill_reminder_time',       '09:00', 'Time of day refill reminders are sent'),
  ('reminder_grace_minutes',     '120',   'Due reminders older than this are marked expired instead of sent'),
  ('unconfirmed_after_minutes',  '60',    'Minutes after a dose before an unanswered reminder is flagged as unconfirmed'),
  ('sms_enabled',                '1',     'Send simulated SMS notifications (1 = yes, 0 = no)'),
  ('email_enabled',              '1',     'Send email notifications when an email provider is configured (1 = yes, 0 = no)'),
  ('public_site_url',            '',      'Public address of the deployed website (used for QR code sharing and email links)'),
  ('self_registration_enabled',  '1',     'Allow patients to create their own account from the homepage (1 = yes, 0 = no)');

-- Migrations already contained in this schema
CREATE TABLE schema_migrations (
  name VARCHAR(150) PRIMARY KEY,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
INSERT INTO schema_migrations (name) VALUES ('002_i18n_theme_onboarding_email.sql');
