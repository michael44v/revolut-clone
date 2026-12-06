-- Backfill travel spend for purchases recorded before spend tracking.
INSERT INTO `travel_spend` (`user_id`, `category`, `country`, `currency`, `amount_minor`, `source_type`, `source_id`, `created_at`)
SELECT e.`user_id`, 'esim', e.`country_region`, e.`currency`, e.`price_minor`, 'esim', e.`esim_uid`, e.`purchased_at`
FROM `esims` e
WHERE NOT EXISTS (SELECT 1 FROM `travel_spend` t WHERE t.`source_id` = e.`esim_uid`);

INSERT INTO `travel_spend` (`user_id`, `category`, `country`, `currency`, `amount_minor`, `source_type`, `source_id`, `created_at`)
SELECT l.`user_id`, 'lounge', NULL, l.`currency`, l.`price_minor`, 'lounge', l.`pass_uid`, l.`purchased_at`
FROM `lounge_passes` l
WHERE NOT EXISTS (SELECT 1 FROM `travel_spend` t WHERE t.`source_id` = l.`pass_uid`);

INSERT INTO `travel_spend` (`user_id`, `category`, `country`, `currency`, `amount_minor`, `source_type`, `source_id`, `created_at`)
SELECT p.`user_id`, 'insurance', NULL, p.`currency`, p.`premium_minor`, 'insurance', p.`policy_uid`, p.`created_at`
FROM `insurance_policies` p
WHERE NOT EXISTS (SELECT 1 FROM `travel_spend` t WHERE t.`source_id` = p.`policy_uid`);

INSERT INTO `travel_spend` (`user_id`, `category`, `country`, `currency`, `amount_minor`, `source_type`, `source_id`, `created_at`)
SELECT b.`user_id`, 'hotel', b.`country`, b.`currency`, b.`total_minor`, 'hotel_booking', b.`booking_uid`, b.`created_at`
FROM `hotel_bookings` b
WHERE NOT EXISTS (SELECT 1 FROM `travel_spend` t WHERE t.`source_id` = b.`booking_uid`);
