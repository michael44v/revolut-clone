-- History & statements: statement exports.
CREATE TABLE IF NOT EXISTS `statements` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `statement_uid` VARCHAR(64) NOT NULL UNIQUE,
  `user_id` INT UNSIGNED NOT NULL,
  `wallet_id` INT UNSIGNED DEFAULT NULL,
  `currency` VARCHAR(4) NOT NULL,
  `period_start` DATE NOT NULL,
  `period_end` DATE NOT NULL,
  `format` ENUM('pdf','csv') NOT NULL DEFAULT 'pdf',
  `file_url` VARCHAR(500) DEFAULT NULL,
  `status` ENUM('pending','ready','failed') NOT NULL DEFAULT 'pending',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  FOREIGN KEY (`wallet_id`) REFERENCES `wallets` (`id`) ON DELETE SET NULL,
  INDEX `idx_statements_user` (`user_id`),
  INDEX `idx_statements_period` (`period_start`,`period_end`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
