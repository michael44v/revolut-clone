-- 2026_12_27_sms_otp.sql
-- SMS OTP verification through a self-hosted Android SMS gateway.
--
-- Safe to run more than once against an existing database:
--   mysql --default-character-set=utf8mb4 -u fintech_user -p fintech_db \
--     < backend/database/migrations/2026_12_27_sms_otp.sql
--
-- Codes are never stored in plaintext. `code_hash` holds
-- HMAC-SHA256(phone + ':' + code) with the server-only SMS_OTP_HASH_KEY.
-- A challenge is usable only while status='pending', before expires_at,
-- and with fewer than 5 wrong attempts.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `sms_otp_challenges` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `phone` VARCHAR(32) NOT NULL,
  `purpose` ENUM('register', 'login') NOT NULL,
  `code_hash` VARCHAR(64) NOT NULL,
  `status` ENUM('pending', 'verified', 'expired', 'locked', 'superseded', 'failed', 'used') NOT NULL DEFAULT 'pending',
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `ip_address` VARCHAR(45) DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `verified_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_otp_phone_purpose` (`phone`, `purpose`),
  INDEX `idx_otp_phone_created` (`phone`, `created_at`),
  INDEX `idx_otp_ip_created` (`ip_address`, `created_at`),
  INDEX `idx_otp_status_expires` (`status`, `expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One-time tickets handed to the client after a successful OTP verify.
-- They carry the verified state into /auth/register and /auth/otp/login-complete
-- without trusting anything the client sends about the phone number.
CREATE TABLE IF NOT EXISTS `sms_otp_tickets` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `token_hash` VARCHAR(64) NOT NULL UNIQUE,
  `challenge_id` INT UNSIGNED NOT NULL,
  `purpose` ENUM('register', 'login') NOT NULL,
  `user_id` INT UNSIGNED NOT NULL DEFAULT 0,
  `expires_at` DATETIME NOT NULL,
  `used_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_otp_ticket_challenge` (`challenge_id`),
  FOREIGN KEY (`challenge_id`) REFERENCES `sms_otp_challenges` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- users.phone_verified_at: set when a phone account finishes an OTP-checked
-- registration or a verified OTP login. Idempotent add below.
SET @phone_verified_col_exists := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'users'
    AND column_name = 'phone_verified_at'
);
SET @phone_verified_col_sql := IF(
  @phone_verified_col_exists = 0,
  'ALTER TABLE `users` ADD COLUMN `phone_verified_at` DATETIME NULL',
  'SELECT 1'
);
PREPARE phone_verified_col_stmt FROM @phone_verified_col_sql;
EXECUTE phone_verified_col_stmt;
DEALLOCATE PREPARE phone_verified_col_stmt;
