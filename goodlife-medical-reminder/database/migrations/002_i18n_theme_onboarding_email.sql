-- 002: language & theme preferences, first-login onboarding, email delivery
-- tracking, public site settings. Existing records are preserved.

ALTER TABLE users
  ADD COLUMN language ENUM('en','rw','fr','sw') NOT NULL DEFAULT 'en' AFTER phone,
  ADD COLUMN theme ENUM('system','light','dark') NOT NULL DEFAULT 'system' AFTER language,
  ADD COLUMN first_login_at DATETIME NULL AFTER last_login_at,
  ADD COLUMN onboarding_completed_at DATETIME NULL AFTER first_login_at,
  ADD COLUMN welcome_email_sent_at DATETIME NULL AFTER onboarding_completed_at,
  ADD COLUMN self_registered TINYINT(1) NOT NULL DEFAULT 0 AFTER welcome_email_sent_at;

-- Accounts that already signed in are not "first-time" users, and existing
-- accounts must not receive a welcome email retroactively.
UPDATE users SET first_login_at = last_login_at, onboarding_completed_at = last_login_at
 WHERE last_login_at IS NOT NULL;
UPDATE users SET welcome_email_sent_at = created_at;

-- Notifications can now also be addressed to staff (account emails).
ALTER TABLE notifications
  MODIFY patient_id INT UNSIGNED NULL,
  MODIFY notification_type ENUM('medication','appointment','refill','system','account') NOT NULL,
  ADD COLUMN user_id INT UNSIGNED NULL AFTER patient_id,
  ADD COLUMN provider_message_id VARCHAR(255) NULL AFTER error_message,
  ADD KEY idx_notifications_user (user_id),
  ADD CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

UPDATE notifications n JOIN patients p ON p.id = n.patient_id SET n.user_id = p.user_id;

INSERT IGNORE INTO system_settings (setting_key, setting_value, description) VALUES
  ('public_site_url', '', 'Public address of the deployed website (used for QR code sharing and email links)'),
  ('self_registration_enabled', '1', 'Allow patients to create their own account from the homepage (1 = yes, 0 = no)');
