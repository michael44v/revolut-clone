-- KYC document capture: selected document type, front and back images and a selfie.
ALTER TABLE `users`
  ADD COLUMN `kyc_document_type` VARCHAR(32) DEFAULT NULL AFTER `kyc_document_url`,
  ADD COLUMN `kyc_document_front_url` VARCHAR(500) DEFAULT NULL AFTER `kyc_document_type`,
  ADD COLUMN `kyc_document_back_url` VARCHAR(500) DEFAULT NULL AFTER `kyc_document_front_url`,
  ADD COLUMN `kyc_selfie_url` VARCHAR(500) DEFAULT NULL AFTER `kyc_document_back_url`;

-- Submissions wait for admin review; new users still start unverified.
ALTER TABLE `users`
  MODIFY COLUMN `kyc_status` ENUM('unverified', 'pending', 'verified', 'rejected') DEFAULT 'unverified';
