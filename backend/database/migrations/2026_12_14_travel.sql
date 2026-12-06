-- Travel & lifestyle hub.
CREATE TABLE IF NOT EXISTS `hotel_bookings` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `booking_uid` VARCHAR(64) NOT NULL UNIQUE,
  `user_id` INT UNSIGNED NOT NULL,
  `provider` VARCHAR(50) NOT NULL DEFAULT 'mock',
  `hotel_id` VARCHAR(64) NOT NULL,
  `hotel_name` VARCHAR(200) NOT NULL,
  `city` VARCHAR(100) DEFAULT NULL,
  `country` VARCHAR(64) DEFAULT NULL,
  `check_in` DATE NOT NULL,
  `check_out` DATE NOT NULL,
  `guests` INT UNSIGNED NOT NULL DEFAULT 1,
  `total_minor` BIGINT NOT NULL DEFAULT 0,
  `currency` VARCHAR(4) NOT NULL DEFAULT 'USD',
  `status` ENUM('pending','confirmed','cancelled','completed') NOT NULL DEFAULT 'pending',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  INDEX `idx_hotel_user` (`user_id`),
  INDEX `idx_hotel_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `esims` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `esim_uid` VARCHAR(64) NOT NULL UNIQUE,
  `user_id` INT UNSIGNED NOT NULL,
  `provider` VARCHAR(50) NOT NULL DEFAULT 'mock',
  `country_region` VARCHAR(100) NOT NULL,
  `plan_name` VARCHAR(100) NOT NULL,
  `data_gb` DECIMAL(8,2) NOT NULL DEFAULT 0,
  `validity_days` INT UNSIGNED NOT NULL DEFAULT 30,
  `price_minor` BIGINT NOT NULL DEFAULT 0,
  `currency` VARCHAR(4) NOT NULL DEFAULT 'USD',
  `activation_code` VARCHAR(200) DEFAULT NULL,
  `qr_payload` TEXT DEFAULT NULL,
  `status` ENUM('purchased','active','expired','cancelled') NOT NULL DEFAULT 'purchased',
  `purchased_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  INDEX `idx_esim_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `lounge_passes` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `pass_uid` VARCHAR(64) NOT NULL UNIQUE,
  `user_id` INT UNSIGNED NOT NULL,
  `provider` VARCHAR(50) NOT NULL DEFAULT 'mock',
  `airport` VARCHAR(8) NOT NULL,
  `lounge_name` VARCHAR(200) NOT NULL,
  `visit_date` DATE NOT NULL,
  `price_minor` BIGINT NOT NULL DEFAULT 0,
  `currency` VARCHAR(4) NOT NULL DEFAULT 'USD',
  `pass_code` VARCHAR(100) DEFAULT NULL,
  `qr_payload` TEXT DEFAULT NULL,
  `status` ENUM('purchased','used','expired','cancelled') NOT NULL DEFAULT 'purchased',
  `purchased_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  INDEX `idx_lounge_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `insurance_policies` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `policy_uid` VARCHAR(64) NOT NULL UNIQUE,
  `user_id` INT UNSIGNED NOT NULL,
  `provider` VARCHAR(50) NOT NULL DEFAULT 'mock',
  `plan` VARCHAR(100) NOT NULL,
  `coverage_summary` TEXT DEFAULT NULL,
  `premium_minor` BIGINT NOT NULL DEFAULT 0,
  `currency` VARCHAR(4) NOT NULL DEFAULT 'USD',
  `start_date` DATE NOT NULL,
  `end_date` DATE NOT NULL,
  `status` ENUM('active','expired','cancelled') NOT NULL DEFAULT 'active',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  INDEX `idx_insurance_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `travel_spend` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `category` VARCHAR(50) NOT NULL,
  `country` VARCHAR(64) DEFAULT NULL,
  `currency` VARCHAR(4) NOT NULL,
  `amount_minor` BIGINT NOT NULL DEFAULT 0,
  `source_type` VARCHAR(50) DEFAULT NULL,
  `source_id` VARCHAR(64) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  INDEX `idx_travel_spend_user` (`user_id`),
  INDEX `idx_travel_spend_country` (`country`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
