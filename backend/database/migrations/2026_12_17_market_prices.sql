-- Trading: cache last known market price server-side.
ALTER TABLE `markets`
  ADD COLUMN `last_price` DECIMAL(18,8) DEFAULT NULL AFTER `min_order_size`,
  ADD COLUMN `last_price_updated_at` DATETIME DEFAULT NULL AFTER `last_price`;
