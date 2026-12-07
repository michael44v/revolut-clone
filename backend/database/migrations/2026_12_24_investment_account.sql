-- Investment account: a separate pot funded from the user's currency accounts.
-- Trades post margin and P&L here, so profit and loss are measured against the
-- money the user actually moved in (net deposits) instead of the whole wallet.

CREATE TABLE IF NOT EXISTS `investment_accounts` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL UNIQUE,
  `currency` VARCHAR(4) NOT NULL DEFAULT 'USD',
  `balance_minor` BIGINT NOT NULL DEFAULT 0,
  `net_deposited_minor` BIGINT NOT NULL DEFAULT 0,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  INDEX `idx_investment_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Stocks become their own asset type so the app can list equities separately
-- from ETFs and crypto.
ALTER TABLE `markets`
  MODIFY COLUMN `asset_type` ENUM('crypto','etf','stock') NOT NULL;

-- 12 fiat currencies quoted against USD (USD itself is the pivot, rate 1).
INSERT INTO `exchange_rates` (`pair`, `base_currency`, `quote_currency`, `rate`, `change_percentage`, `is_up`)
VALUES
  ('USD/USD', 'USD', 'USD', 1.000000, '0.00%', 1),
  ('EUR/USD', 'EUR', 'USD', 1.082400, '+0.15%', 1),
  ('GBP/USD', 'GBP', 'USD', 1.291500, '+0.32%', 1),
  ('CAD/USD', 'CAD', 'USD', 0.735000, '-0.08%', 0),
  ('AUD/USD', 'AUD', 'USD', 0.661200, '+0.21%', 1),
  ('CHF/USD', 'CHF', 'USD', 1.124000, '+0.05%', 1),
  ('JPY/USD', 'JPY', 'USD', 0.006400, '-0.42%', 0),
  ('CNY/USD', 'CNY', 'USD', 0.138200, '+0.03%', 1),
  ('INR/USD', 'INR', 'USD', 0.011900, '-0.11%', 0),
  ('SGD/USD', 'SGD', 'USD', 0.744000, '+0.09%', 1),
  ('AED/USD', 'AED', 'USD', 0.272300, '0.00%', 1),
  ('ZAR/USD', 'ZAR', 'USD', 0.054100, '-0.27%', 0)
ON DUPLICATE KEY UPDATE `rate` = VALUES(`rate`), `change_percentage` = VALUES(`change_percentage`);

-- 5 crypto markets.
INSERT INTO `markets` (`market_uid`,`symbol`,`name`,`asset_type`,`base_asset`,`quote_currency`,`leverage_cap`,`last_price`)
VALUES
  ('mkt_btc','BTC','Bitcoin','crypto','BTC','USD',100, 97000.00000000),
  ('mkt_eth','ETH','Ethereum','crypto','ETH','USD',50, 3400.00000000),
  ('mkt_sol','SOL','Solana','crypto','SOL','USD',25, 190.00000000),
  ('mkt_xrp','XRP','XRP','crypto','XRP','USD',20, 2.31000000),
  ('mkt_ada','ADA','Cardano','crypto','ADA','USD',20, 0.92000000)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

-- 15 stocks.
INSERT INTO `markets` (`market_uid`,`symbol`,`name`,`asset_type`,`base_asset`,`quote_currency`,`leverage_cap`,`last_price`)
VALUES
  ('mkt_aapl','AAPL','Apple Inc.','stock','AAPL','USD',5, 232.00000000),
  ('mkt_msft','MSFT','Microsoft Corp.','stock','MSFT','USD',5, 420.00000000),
  ('mkt_nvda','NVDA','NVIDIA Corp.','stock','NVDA','USD',5, 138.00000000),
  ('mkt_amzn','AMZN','Amazon.com Inc.','stock','AMZN','USD',5, 205.00000000),
  ('mkt_googl','GOOGL','Alphabet Inc.','stock','GOOGL','USD',5, 175.00000000),
  ('mkt_meta','META','Meta Platforms Inc.','stock','META','USD',5, 590.00000000),
  ('mkt_tsla','TSLA','Tesla Inc.','stock','TSLA','USD',5, 340.00000000),
  ('mkt_nflx','NFLX','Netflix Inc.','stock','NFLX','USD',5, 890.00000000),
  ('mkt_amd','AMD','Advanced Micro Devices','stock','AMD','USD',5, 140.00000000),
  ('mkt_jpm','JPM','JPMorgan Chase & Co.','stock','JPM','USD',5, 240.00000000),
  ('mkt_v','V','Visa Inc.','stock','V','USD',5, 310.00000000),
  ('mkt_dis','DIS','Walt Disney Co.','stock','DIS','USD',5, 110.00000000),
  ('mkt_ko','KO','Coca-Cola Co.','stock','KO','USD',5, 62.00000000),
  ('mkt_ba','BA','Boeing Co.','stock','BA','USD',5, 180.00000000),
  ('mkt_intc','INTC','Intel Corp.','stock','INTC','USD',5, 22.00000000)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

-- Give every existing user an (empty) investing account so the page has a
-- balance to show before their first deposit.
INSERT INTO `investment_accounts` (`user_id`)
SELECT `id` FROM `users`
ON DUPLICATE KEY UPDATE `user_id` = `investment_accounts`.`user_id`;
