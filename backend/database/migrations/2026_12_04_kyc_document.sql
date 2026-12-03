-- Migration: store KYC ID document URL
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS kyc_document_url VARCHAR(500) DEFAULT NULL AFTER tier;
