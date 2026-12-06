-- Older deployments used different side values per table, which made order
-- placement fail with "Data truncated for column 'side'". Accept both
-- vocabularies everywhere so reads and writes stay compatible.
ALTER TABLE `trading_orders`
  MODIFY COLUMN `side` ENUM('buy','sell','long','short') NOT NULL;

ALTER TABLE `positions`
  MODIFY COLUMN `side` ENUM('long','short','buy','sell') NOT NULL;

ALTER TABLE `trades`
  MODIFY COLUMN `side` ENUM('buy','sell','long','short') NOT NULL;
