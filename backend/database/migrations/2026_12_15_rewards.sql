-- Rewards & cashback.
CREATE TABLE IF NOT EXISTS `rewards` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL UNIQUE,
  `points_balance` BIGINT NOT NULL DEFAULT 0,
  `cashback_balance_minor` BIGINT NOT NULL DEFAULT 0,
  `cashback_currency` VARCHAR(4) NOT NULL DEFAULT 'USD',
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cashback_transactions` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `cashback_uid` VARCHAR(64) NOT NULL UNIQUE,
  `user_id` INT UNSIGNED NOT NULL,
  `source_type` VARCHAR(50) NOT NULL,
  `source_id` VARCHAR(64) DEFAULT NULL,
  `points_earned` BIGINT NOT NULL DEFAULT 0,
  `cashback_minor` BIGINT NOT NULL DEFAULT 0,
  `currency` VARCHAR(4) NOT NULL DEFAULT 'USD',
  `status` ENUM('pending','posted','redeemed') NOT NULL DEFAULT 'posted',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  INDEX `idx_cashback_user` (`user_id`),
  INDEX `idx_cashback_source` (`source_type`,`source_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `reward_redemptions` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `redemption_uid` VARCHAR(64) NOT NULL UNIQUE,
  `user_id` INT UNSIGNED NOT NULL,
  `points_used` BIGINT NOT NULL DEFAULT 0,
  `cashback_minor` BIGINT NOT NULL DEFAULT 0,
  `currency` VARCHAR(4) NOT NULL DEFAULT 'USD',
  `status` ENUM('pending','completed','failed') NOT NULL DEFAULT 'completed',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  INDEX `idx_redemption_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
