-- Admin controls: account suspension.
-- The admin API also creates these columns on first use if this migration has
-- not been applied yet, so running it manually is optional but recommended.

ALTER TABLE `users`
  ADD COLUMN `status` ENUM('active', 'suspended') NOT NULL DEFAULT 'active' AFTER `is_admin`,
  ADD COLUMN `suspended_reason` VARCHAR(255) DEFAULT NULL AFTER `status`,
  ADD COLUMN `suspended_at` DATETIME DEFAULT NULL AFTER `suspended_reason`;
