-- Trading: markets (crypto + ETFs).
CREATE TABLE IF NOT EXISTS `markets` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `market_uid` VARCHAR(64) NOT NULL UNIQUE,
  `symbol` VARCHAR(16) NOT NULL UNIQUE,
  `name` VARCHAR(100) NOT NULL,
  `asset_type` ENUM('crypto','etf') NOT NULL,
  `base_asset` VARCHAR(8) NOT NULL,
  `quote_currency` VARCHAR(4) NOT NULL DEFAULT 'USD',
  `leverage_cap` INT UNSIGNED NOT NULL DEFAULT 10,
  `tick_size` DECIMAL(18,8) NOT NULL DEFAULT 0.01,
  `min_order_size` DECIMAL(18,8) NOT NULL DEFAULT 0.0001,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_markets_type` (`asset_type`),
  INDEX `idx_markets_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed a few markets (idempotent).
INSERT INTO `markets` (`market_uid`,`symbol`,`name`,`asset_type`,`base_asset`,`quote_currency`,`leverage_cap`)
VALUES
  ('mkt_btc','BTC','Bitcoin','crypto','BTC','USD',100),
  ('mkt_eth','ETH','Ethereum','crypto','ETH','USD',50),
  ('mkt_sol','SOL','Solana','crypto','SOL','USD',25),
  ('mkt_spy','SPY','SPDR S&P 500 ETF','etf','SPY','USD',5),
  ('mkt_qqq','QQQ','Invesco QQQ Trust','etf','QQQ','USD',5),
  ('mkt_vti','VTI','Vanguard Total Stock Market ETF','etf','VTI','USD',5)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);
