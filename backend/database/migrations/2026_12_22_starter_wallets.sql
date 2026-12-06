-- Give every user without wallets the standard multi-currency accounts.
-- Demo accounts receive a larger starting balance so trading, hotels and
-- eSIMs can be explored immediately; regular accounts get the starter amounts.
INSERT INTO `wallets` (`wallet_uid`, `user_id`, `currency`, `name`, `symbol`, `flag`, `balance_minor`, `is_primary`)
SELECT
  CONCAT('wlt_', LOWER(c.`currency`), '_', u.`id`),
  u.`id`,
  c.`currency`,
  c.`name`,
  c.`symbol`,
  c.`flag`,
  CASE
    WHEN c.`currency` = 'USD' THEN IF(u.`is_demo` = 1, 1000000, 10000)
    WHEN c.`currency` = 'GBP' THEN IF(u.`is_demo` = 1, 500000, 5000)
    WHEN c.`currency` = 'EUR' THEN IF(u.`is_demo` = 1, 500000, 5000)
    ELSE 0
  END,
  IF(c.`currency` = 'USD', 1, 0)
FROM `users` u
JOIN (
  SELECT 'USD' AS `currency`, 'US Dollar' AS `name`, '$' AS `symbol`, 'US' AS `flag`
  UNION ALL SELECT 'GBP', 'British Pound', '£', 'GB'
  UNION ALL SELECT 'EUR', 'Euro', '€', 'EU'
  UNION ALL SELECT 'CAD', 'Canadian Dollar', 'C$', 'CA'
) c
WHERE NOT EXISTS (SELECT 1 FROM `wallets` w WHERE w.`user_id` = u.`id`);
