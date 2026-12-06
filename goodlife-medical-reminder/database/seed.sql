-- =====================================================================
-- GoodLife Smart Medical Reminder System - demo seed data
-- FICTIONAL data for development and testing only (SRS 1.4).
--
-- All demo accounts use the password:  Password@123
--   admin      / admin@goodlife.test       (Administrator)
--   dr.mugisha / mugisha@goodlife.test     (Doctor)
--   dr.uwase   / uwase@goodlife.test       (Doctor)
--   pharm.keza / keza@goodlife.test        (Pharmacist)
--   jdoe       / jdoe@example.test         (Patient)
--   asmith     / asmith@example.test       (Patient)
--   bkamali    / bkamali@example.test      (Patient)
--
-- Dates are relative to the day the seed is loaded so the demo always has
-- upcoming appointments and refills.
-- =====================================================================

USE goodlife_medical_reminder;

SET @pw = '$2b$10$fn7QzGTgWtbppxCHmiHD3O9wvTZAfo5bhgeCP48AGxlwDiU40KqHW';

INSERT INTO users (id, username, email, password_hash, role, first_name, last_name, phone) VALUES
  (1, 'admin',      'admin@goodlife.test',   @pw, 'admin',      'System',   'Administrator', '+250700000001'),
  (2, 'dr.mugisha', 'mugisha@goodlife.test', @pw, 'doctor',     'Eric',     'Mugisha',       '+250700000002'),
  (3, 'dr.uwase',   'uwase@goodlife.test',   @pw, 'doctor',     'Grace',    'Uwase',         '+250700000003'),
  (4, 'pharm.keza', 'keza@goodlife.test',    @pw, 'pharmacist', 'Aline',    'Keza',          '+250700000004'),
  (5, 'jdoe',       'jdoe@example.test',     @pw, 'patient',    'John',     'Doe',           '+250788000101'),
  (6, 'asmith',     'asmith@example.test',   @pw, 'patient',    'Alice',    'Smith',         '+250788000102'),
  (7, 'bkamali',    'bkamali@example.test',  @pw, 'patient',    'Brian',    'Kamali',        NULL);

INSERT INTO doctors (id, user_id, specialization, license_number) VALUES
  (1, 2, 'General Practice', 'MD-2019-0142'),
  (2, 3, 'Internal Medicine', 'MD-2017-0088');

INSERT INTO pharmacists (id, user_id, license_number) VALUES
  (1, 4, 'PH-2020-0311');

INSERT INTO patients (id, user_id, patient_number, date_of_birth, gender, address,
                      emergency_contact_name, emergency_contact_phone, assigned_doctor_id, notify_sms, notify_email) VALUES
  (1, 5, 'GL-2026-00001', '1985-04-12', 'male',   'KG 11 Ave, Kigali',  'Mary Doe',     '+250788000201', 1, 1, 1),
  (2, 6, 'GL-2026-00002', '1992-09-30', 'female', 'KN 5 Rd, Kigali',    'Tom Smith',    '+250788000202', 1, 1, 0),
  (3, 7, 'GL-2026-00003', '1970-01-22', 'male',   'Musanze',            'Ruth Kamali',  '+250788000203', 2, 1, 1);

INSERT INTO medications (id, name, generic_name, form, strength, description, stock_quantity, is_available) VALUES
  (1, 'Amoxicillin',  'Amoxicillin',            'Capsule', '500 mg', 'Antibiotic',                     400, 1),
  (2, 'Metformin',    'Metformin hydrochloride', 'Tablet',  '500 mg', 'Blood glucose control',          800, 1),
  (3, 'Amlodipine',   'Amlodipine besylate',     'Tablet',  '5 mg',   'Blood pressure control',         600, 1),
  (4, 'Paracetamol',  'Acetaminophen',           'Tablet',  '500 mg', 'Pain and fever relief',          1500, 1),
  (5, 'Atorvastatin', 'Atorvastatin calcium',    'Tablet',  '20 mg',  'Cholesterol control',            300, 1),
  (6, 'Salbutamol',   'Salbutamol sulfate',      'Inhaler', '100 mcg','Bronchodilator',                 40, 1),
  (7, 'Omeprazole',   'Omeprazole',              'Capsule', '20 mg',  'Reduces stomach acid',           0, 0),
  (8, 'Insulin Glargine', 'Insulin glargine',    'Injection','100 IU/ml','Long-acting insulin',          25, 1);

INSERT INTO prescriptions (id, patient_id, doctor_id, medication_id, dosage, frequency, start_date, end_date,
                           instructions, quantity_prescribed, refills_allowed, status) VALUES
  (1, 1, 1, 2, '1 tablet (500 mg)', 'Twice daily',      DATE_SUB(CURDATE(), INTERVAL 20 DAY), NULL,
      'Take with meals', 60, 3, 'active'),
  (2, 1, 1, 3, '1 tablet (5 mg)',   'Once daily',       DATE_SUB(CURDATE(), INTERVAL 20 DAY), NULL,
      'Take in the morning', 30, 5, 'active'),
  (3, 2, 1, 1, '1 capsule (500 mg)', 'Three times daily', DATE_SUB(CURDATE(), INTERVAL 2 DAY), DATE_ADD(CURDATE(), INTERVAL 5 DAY),
      'Complete the full course even if you feel better', 21, 0, 'active'),
  (4, 3, 2, 5, '1 tablet (20 mg)',  'Once daily',       DATE_SUB(CURDATE(), INTERVAL 60 DAY), NULL,
      'Take at bedtime', 30, 6, 'active'),
  (5, 3, 2, 4, '2 tablets (1 g)',   'As directed',      DATE_SUB(CURDATE(), INTERVAL 40 DAY), DATE_SUB(CURDATE(), INTERVAL 33 DAY),
      'For fever only', 20, 0, 'completed');

INSERT INTO medication_schedules (prescription_id, dose_time) VALUES
  (1, '08:00:00'), (1, '20:00:00'),
  (2, '07:30:00'),
  (3, '07:00:00'), (3, '14:00:00'), (3, '21:00:00'),
  (4, '22:00:00'),
  (5, '09:00:00');

INSERT INTO appointments (patient_id, doctor_id, appointment_datetime, reason, notes, status, created_by) VALUES
  (1, 1, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 1 DAY), '10:00:00'), 'Diabetes follow-up', 'Bring glucose log', 'scheduled', 2),
  (2, 1, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 6 DAY), '09:30:00'), 'Post-antibiotic review', NULL, 'scheduled', 1),
  (3, 2, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 3 DAY), '15:00:00'), 'Cholesterol check', 'Fasting blood test', 'scheduled', 3),
  (1, 1, TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 14 DAY), '11:00:00'), 'Initial consultation', NULL, 'completed', 2),
  (3, 2, TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 5 DAY), '10:00:00'), 'Blood pressure check', NULL, 'cancelled', 3);

INSERT INTO prescription_refills (prescription_id, expected_refill_date, supply_days, quantity_dispensed, status, completed_at, recorded_by, notes) VALUES
  (1, DATE_SUB(CURDATE(), INTERVAL 20 DAY), 30, 60, 'completed', DATE_SUB(NOW(), INTERVAL 20 DAY), 4, 'Initial supply'),
  (1, DATE_ADD(CURDATE(), INTERVAL 2 DAY),  30, NULL, 'pending', NULL, 4, NULL),
  (2, DATE_ADD(CURDATE(), INTERVAL 10 DAY), 30, NULL, 'pending', NULL, 4, NULL),
  (4, DATE_SUB(CURDATE(), INTERVAL 1 DAY),  30, NULL, 'pending', NULL, 4, 'Patient has not collected yet');

INSERT INTO activity_logs (user_id, action, entity_type, details) VALUES
  (1, 'seed_loaded', 'system', 'Demo data loaded');
