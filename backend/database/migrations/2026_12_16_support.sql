-- In-app AI customer support.
CREATE TABLE IF NOT EXISTS `support_chats` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `chat_uid` VARCHAR(64) NOT NULL UNIQUE,
  `user_id` INT UNSIGNED NOT NULL,
  `status` ENUM('open','escalated','closed') NOT NULL DEFAULT 'open',
  `escalated_at` DATETIME DEFAULT NULL,
  `escalation_reason` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  INDEX `idx_support_chat_user` (`user_id`),
  INDEX `idx_support_chat_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_messages` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `message_uid` VARCHAR(64) NOT NULL UNIQUE,
  `chat_id` INT UNSIGNED NOT NULL,
  `sender` ENUM('user','assistant','system') NOT NULL,
  `content` TEXT NOT NULL,
  `metadata_json` JSON DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`chat_id`) REFERENCES `support_chats` (`id`) ON DELETE CASCADE,
  INDEX `idx_support_msg_chat` (`chat_id`),
  INDEX `idx_support_msg_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- App config (single source for support phone, etc.)
CREATE TABLE IF NOT EXISTS `app_config` (
  `config_key` VARCHAR(64) NOT NULL PRIMARY KEY,
  `config_value` VARCHAR(500) NOT NULL,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `app_config` (`config_key`,`config_value`)
VALUES ('SUPPORT_PHONE_NUMBER','<TO BE ADDED>')
ON DUPLICATE KEY UPDATE `config_value` = VALUES(`config_value`);
