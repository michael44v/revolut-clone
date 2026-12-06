-- Trading: intraday price candles for the live trade chart.
CREATE TABLE IF NOT EXISTS `market_candles` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `symbol` VARCHAR(16) NOT NULL,
  `price` DECIMAL(18,8) NOT NULL,
  `recorded_at` DATETIME NOT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_candle_symbol_time` (`symbol`, `recorded_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Give every active market a sane starting price so the chart has a baseline.
UPDATE `markets`
SET `last_price` = CASE `symbol`
    WHEN 'BTC' THEN 97000
    WHEN 'ETH' THEN 3400
    WHEN 'SOL' THEN 190
    WHEN 'SPY' THEN 590
    WHEN 'QQQ' THEN 520
    WHEN 'VTI' THEN 290
    ELSE 100
  END,
  `last_price_updated_at` = NOW()
WHERE `last_price` IS NULL OR `last_price` <= 0;
