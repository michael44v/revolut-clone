// Revolut Prepaid Visa and Revolut Prepaid Mastercard Cardholder Agreement.
// Combined content shown to the user before creating a virtual card for the
// first time. Parts 1-3 are sections 1-42; Schedule A is the fee schedule and
// the addenda are the Digital Wallet Terms of Use and the ACH Origination
// Agreement.

import { PART1 } from './part1';
import { PART2 } from './part2';
import { PART3 } from './part3';
import { SCHEDULE_A } from './scheduleA';
import { DIGITAL_WALLET_TERMS, ACH_ORIGINATION_AGREEMENT } from './addenda';

export const CARDHOLDER_INTRO =
  'IMPORTANT - PLEASE READ CAREFULLY. THIS AGREEMENT CONTAINS AN ARBITRATION PROVISION REQUIRING ALL CLAIMS (EXCEPT CLAIMS ELIGIBLE FOR SMALL CLAIMS COURT) TO BE RESOLVED BY BINDING ARBITRATION. BY OPENING AN ACCOUNT YOU AGREE TO OUR TERMS AND CONDITIONS.';

// The agreement text uses this placeholder wherever the customer is told to
// call support. It is replaced at render time with the live number from the
// admin panel (see supportService.getPhone), so changing the support number
// in admin changes this text too. The placeholder itself keeps the default
// number as the value before the fetch resolves / if it fails.
export const SUPPORT_PHONE_PLACEHOLDER = '{{SUPPORT_PHONE}}';
export const DEFAULT_SUPPORT_PHONE = '+1 559 741 3428';

export const CARDHOLDER_AGREEMENT = [
  ...PART1,
  ...PART2,
  ...PART3,
  ...SCHEDULE_A,
  ...DIGITAL_WALLET_TERMS,
  ...ACH_ORIGINATION_AGREEMENT,
];

/**
 * Return the agreement with every {{SUPPORT_PHONE}} occurrence in the
 * section body / rows / bullets replaced by the given live support number.
 */
export function withSupportPhone(agreement, phone) {
  const number = String(phone || '').trim() || DEFAULT_SUPPORT_PHONE;
  const fill = (text) =>
    typeof text === 'string'
      ? text.split(SUPPORT_PHONE_PLACEHOLDER).join(number)
      : text;

  return agreement.map((section) => ({
    ...section,
    title: fill(section.title),
    body: fill(section.body),
    rows: Array.isArray(section.rows) ? section.rows.map(fill) : section.rows,
    bullets: Array.isArray(section.bullets)
      ? section.bullets.map(fill)
      : section.bullets,
  }));
}
