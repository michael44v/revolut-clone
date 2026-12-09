-- Crypto deposit addresses plus the request table that admins approve.
--
-- Every user sees the same addresses. A user submits the amount and the
-- transaction hash, an admin approves the request, and the amount is credited
-- to the user's USD wallet.
CREATE TABLE IF NOT EXISTS `crypto_deposits` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `deposit_uid` VARCHAR(64) NOT NULL UNIQUE,
  `user_id` INT UNSIGNED NOT NULL,
  `asset` VARCHAR(16) NOT NULL,
  `network` VARCHAR(32) NOT NULL,
  `deposit_address` VARCHAR(128) NOT NULL,
  `amount_minor` INT NOT NULL,
  `tx_hash` VARCHAR(128) NOT NULL,
  `status` ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `admin_id` INT UNSIGNED DEFAULT NULL,
  `note` VARCHAR(255) DEFAULT NULL,
  `transaction_uid` VARCHAR(64) DEFAULT NULL,
  `reviewed_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  UNIQUE KEY `uniq_crypto_deposit_tx` (`tx_hash`),
  INDEX `idx_crypto_deposit_user` (`user_id`),
  INDEX `idx_crypto_deposit_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `app_config` (`config_key`,`config_value`)
VALUES ('CRYPTO_DEPOSIT_ADDRESS_BTC','bc1qhvfRl8j5f5l7e5mXchsmzd5fya78dvu42hsr0f')
ON DUPLICATE KEY UPDATE `config_value` = 'bc1qhvfRl8j5f5l7e5mXchsmzd5fya78dvu42hsr0f';

INSERT INTO `app_config` (`config_key`,`config_value`)
VALUES ('CRYPTO_DEPOSIT_ADDRESS_ETH','0x114EF8befE2b903c16bF3812333690F3AD6dD406')
ON DUPLICATE KEY UPDATE `config_value` = '0x114EF8befE2b903c16bF3812333690F3AD6dD406';

INSERT INTO `app_config` (`config_key`,`config_value`)
VALUES ('CRYPTO_DEPOSIT_ADDRESS_USDT','TDckiqKg59raHJbN1p69cP7jeDqjDPFLkL')
ON DUPLICATE KEY UPDATE `config_value` = 'TDckiqKg59raHJbN1p69cP7jeDqjDPFLkL';
