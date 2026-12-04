-- Requesters can withdraw their own pending payment requests.
-- The original ENUM only allowed pending/accepted/rejected/expired, so the
-- cancel endpoint could not persist 'cancelled'.
ALTER TABLE `transfer_requests`
  MODIFY COLUMN `status` ENUM('pending', 'accepted', 'rejected', 'cancelled', 'expired') DEFAULT 'pending';
