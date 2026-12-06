-- Trading: trades (fills) and fees.
CREATE TABLE IF NOT EXISTS `trades` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `trade_uid` VARCHAR(64) NOT NULL UNIQUE,
  `user_id` INT UNSIGNED NOT NULL,
  `position_id` INT UNSIGNED DEFAULT NULL,
  `market_id` INT UNSIGNED NOT NULL,
  `order_id` INT UNSIGNED DEFAULT NULL,
  `side` ENUM('buy','sell') NOT NULL,
  `event_type` ENUM('open','close','liquidation','take_profit','stop_loss') NOT NULL DEFAULT 'open',
  `quantity` DECIMAL(18,8) NOT NULL,
  `price` DECIMAL(18,8) NOT NULL,
  `fee_minor` BIGINT NOT NULL DEFAULT 0,
  `pnl_minor` BIGINT NOT NULL DEFAULT 0,
  `currency` VARCHAR(4) NOT NULL DEFAULT 'BTC',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  FOREIGN KEY (`position_id`) REFERENCES `positions` (`id`) ON DELETE SET NULL,
  FOREIGN KEY (`market_id`) REFERENCES `markets` (`id`) ON DELETE RESTRICT,
  FOREIGN KEY (`order_id`) REFERENCES `trading_orders` (`id`) ON DELETE SET NULL,
  INDEX `idx_trades_user` (`user_id`),
  INDEX `idx_trades_position` (`position_id`),
  INDEX `idx_trades_market` (`market_id`),
  INDEX `idx_trades_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `trading_fees` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `fee_uid` VARCHAR(64) NOT NULL UNIQUE,
  `user_id` INT UNSIGNED NOT NULL,
  `position_id` INT UNSIGNED DEFAULT NULL,
  `trade_id` INT UNSIGNED DEFAULT NULL,
  `fee_type` ENUM('open','close','funding','liquidation') NOT NULL DEFAULT 'open',
  `amount_minor` BIGINT NOT NULL DEFAULT 0,
  `currency` VARCHAR(4) NOT NULL DEFAULT 'BTC',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  FOREIGN KEY (`position_id`) REFERENCES `positions` (`id`) ON DELETE SET NULL,
  FOREIGN KEY (`trade_id`) REFERENCES `trades` (`id`) ON DELETE SET NULL,
  INDEX `idx_fees_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
