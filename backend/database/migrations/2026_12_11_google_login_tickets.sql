-- One-time tickets for the browser Google sign-in.
-- The endpoints also create this table on first use (CREATE TABLE IF NOT
-- EXISTS), so running this file is optional but keeps the schema explicit.

CREATE TABLE IF NOT EXISTS `google_login_tickets` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ticket_hash` CHAR(64) NOT NULL,
  `profile_json` TEXT NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `used_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_ticket_hash` (`ticket_hash`),
  KEY `idx_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
