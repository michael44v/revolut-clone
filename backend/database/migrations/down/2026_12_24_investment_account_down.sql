-- Roll back the investment account and the extra market/currency seeds.
DROP TABLE IF EXISTS `investment_accounts`;

DELETE FROM `markets` WHERE `symbol` IN ('XRP','ADA','AAPL','MSFT','NVDA','AMZN','GOOGL','META','TSLA','NFLX','AMD','JPM','V','DIS','KO','BA','INTC');

ALTER TABLE `markets`
  MODIFY COLUMN `asset_type` ENUM('crypto','etf') NOT NULL;
