-- Repair migration.
-- Older multi-column ALTER statements fail as a whole when the first column
-- already exists, which can leave later columns missing. Each column is added
-- here only when it is actually absent, so this file is safe to re-run.

SET NAMES utf8mb4;

-- users: KYC document columns (2026_12_07_kyc_documents.sql)
SET @sql := IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'kyc_document_front_url') = 0,
  'ALTER TABLE `users` ADD COLUMN `kyc_document_front_url` VARCHAR(500) DEFAULT NULL AFTER `kyc_document_type`',
  'SELECT 1'
);
PREPARE repair_stmt FROM @sql;
EXECUTE repair_stmt;
DEALLOCATE PREPARE repair_stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'kyc_document_back_url') = 0,
  'ALTER TABLE `users` ADD COLUMN `kyc_document_back_url` VARCHAR(500) DEFAULT NULL AFTER `kyc_document_front_url`',
  'SELECT 1'
);
PREPARE repair_stmt FROM @sql;
EXECUTE repair_stmt;
DEALLOCATE PREPARE repair_stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'kyc_selfie_url') = 0,
  'ALTER TABLE `users` ADD COLUMN `kyc_selfie_url` VARCHAR(500) DEFAULT NULL AFTER `kyc_document_back_url`',
  'SELECT 1'
);
PREPARE repair_stmt FROM @sql;
EXECUTE repair_stmt;
DEALLOCATE PREPARE repair_stmt;

-- users: account status columns (2026_12_09_admin_controls.sql)
SET @sql := IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'suspended_reason') = 0,
  'ALTER TABLE `users` ADD COLUMN `suspended_reason` VARCHAR(255) DEFAULT NULL AFTER `status`',
  'SELECT 1'
);
PREPARE repair_stmt FROM @sql;
EXECUTE repair_stmt;
DEALLOCATE PREPARE repair_stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'suspended_at') = 0,
  'ALTER TABLE `users` ADD COLUMN `suspended_at` DATETIME DEFAULT NULL AFTER `suspended_reason`',
  'SELECT 1'
);
PREPARE repair_stmt FROM @sql;
EXECUTE repair_stmt;
DEALLOCATE PREPARE repair_stmt;
