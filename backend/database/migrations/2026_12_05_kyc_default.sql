-- Ensure new users default to unverified KYC status
ALTER TABLE `users`
  ALTER COLUMN `kyc_status` SET DEFAULT 'unverified';

-- Mark any non-demo users without a stored KYC document as unverified
UPDATE `users`
  SET `kyc_status` = 'unverified'
  WHERE `is_demo` = 0
    AND (`kyc_document_url` IS NULL OR `kyc_document_url` = '')
    AND `kyc_status` = 'verified';