/**
 * Whether a typed phone number can receive the booking code by text: a
 * Georgian mobile (9 digits starting with 5, "555 12 34 56"), or a number with
 * its country code (11–15 digits, "+995 555 12 34 56", "00 44 …"). Spaces,
 * dashes and brackets don't matter. The API's twin is toSmsNumber
 * (apps/api/src/notifications/sms-number.ts) — it refuses the same numbers.
 */
export function isTextableNumber(phoneNumber: string): boolean {
  let digits = phoneNumber.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 9 && digits.startsWith("5")) return true;
  return digits.length >= 11 && digits.length <= 15;
}
