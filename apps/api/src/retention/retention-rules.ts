// R680: how long the platform keeps what.

/** Bookings keep the customer's details this long after they start. */
export const BOOKING_DETAILS_YEARS = 2;

/** Invoices are kept this many full years after the year they were issued in. */
export const INVOICE_YEARS = 6;

/** Georgia's offset: no daylight saving time since 2005, so a fixed +04:00 is exact. */
const TBILISI_OFFSET_MS = 4 * 60 * 60_000;

/** Bookings that started before this moment have their customer's details removed. */
export function bookingDetailsCutoff(now: Date): Date {
  const cutoff = new Date(now.getTime());
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - BOOKING_DETAILS_YEARS);
  return cutoff;
}

/**
 * Invoices issued before this moment are deleted: 1 January (Tbilisi time) of
 * the year six years back. An invoice from 2026 is kept through 2032 and goes
 * on 1 January 2033.
 */
export function invoiceCutoff(now: Date): Date {
  const tbilisiYear = new Date(now.getTime() + TBILISI_OFFSET_MS).getUTCFullYear();
  return new Date(Date.UTC(tbilisiYear - INVOICE_YEARS, 0, 1) - TBILISI_OFFSET_MS);
}

/**
 * What an anonymized booking keeps of its customer: nothing. The columns that
 * can't be null are emptied, the rest cleared. Date, services, professional,
 * branch, price and status stay — the business's statistics need them, and
 * they say nothing about who came.
 */
export function anonymizedCustomer(now: Date) {
  return {
    userName: "",
    phoneNumber: "",
    phoneKey: "",
    email: "",
    notes: null,
    customerAddress: null,
    customerAddressDetails: null,
    customerAddressNote: null,
    anonymizedAt: now,
  } as const;
}
