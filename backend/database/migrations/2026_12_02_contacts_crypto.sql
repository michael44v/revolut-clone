-- Migration: crypto holdings, ETH rate and recent-contact support
-- Safe to run more than once against an existing database.
--
--   mysql --default-character-set=utf8mb4 -u fintech_user -p fintech_db \
--     < backend/database/migrations/2026_12_02_contacts_crypto.sql

SET NAMES utf8mb4;

-- 1. Crypto holdings (asset quantities in 1e-8 units, never floats)
CREATE TABLE IF NOT EXISTS `crypto_holdings` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `asset` VARCHAR(8) NOT NULL,
  `name` VARCHAR(50) NOT NULL,
  `units` BIGINT NOT NULL DEFAULT 0,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uk_crypto_user_asset` (`user_id`, `asset`),
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  INDEX `idx_crypto_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Exchange rates needed by the crypto converter
INSERT INTO `exchange_rates`
  (`pair`, `base_currency`, `quote_currency`, `rate`, `change_percentage`, `is_up`)
VALUES
  ('BTC/USD', 'BTC', 'USD', 94250.000000, '+2.85%', 1),
  ('ETH/USD', 'ETH', 'USD', 3120.500000, '+1.20%', 1)
ON DUPLICATE KEY UPDATE `rate` = VALUES(`rate`);

-- 3. Recent contacts read from the ledger
SET @contacts_index_exists := (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'transactions'
    AND index_name = 'idx_transactions_counterparty'
);
SET @contacts_index_sql := IF(
  @contacts_index_exists = 0,
  'ALTER TABLE `transactions` ADD INDEX `idx_transactions_counterparty` (`counterparty_name`)',
  'SELECT 1'
);
PREPARE contacts_index_stmt FROM @contacts_index_sql;
EXECUTE contacts_index_stmt;
DEALLOCATE PREPARE contacts_index_stmt;

-- 4. Demo user holdings (0.125 BTC, 0.85 ETH)
INSERT INTO `crypto_holdings` (`user_id`, `asset`, `name`, `units`)
SELECT 1, 'BTC', 'Bitcoin', 12500000 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `crypto_holdings` WHERE `user_id` = 1 AND `asset` = 'BTC');

INSERT INTO `crypto_holdings` (`user_id`, `asset`, `name`, `units`)
SELECT 1, 'ETH', 'Ethereum', 85000000 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `crypto_holdings` WHERE `user_id` = 1 AND `asset` = 'ETH');

-- 5. Existing non-demo users get simulation starter crypto
INSERT INTO `crypto_holdings` (`user_id`, `asset`, `name`, `units`)
SELECT u.`id`, 'BTC', 'Bitcoin', 500000 FROM `users` u
WHERE u.`is_demo` = 0
  AND NOT EXISTS (SELECT 1 FROM `crypto_holdings` c WHERE c.`user_id` = u.`id` AND c.`asset` = 'BTC');

INSERT INTO `crypto_holdings` (`user_id`, `asset`, `name`, `units`)
SELECT u.`id`, 'ETH', 'Ethereum', 5000000 FROM `users` u
WHERE u.`is_demo` = 0
  AND NOT EXISTS (SELECT 1 FROM `crypto_holdings` c WHERE c.`user_id` = u.`id` AND c.`asset` = 'ETH');
