// Twins of packages/shared-types/src/booking.ts. The API can only `import type`
// from shared-types (it runs compiled JS and can't load that package's raw
// TypeScript at runtime), so these values are repeated here — change both.

// R210: services in one booking
export const MAX_SERVICES_PER_BOOKING = 5;

// R220: the gap choices an owner may pick, in minutes. 0 = strictly back to back.
export const VISIT_GAP_OPTIONS: readonly number[] = [0, 5, 10, 15, 20, 30, 45, 60];

// R220: the planner tries gaps in these steps, smallest first, up to the tenant's
// maximum. Every option above is a multiple of it.
export const VISIT_GAP_STEP_MINUTES = 5;

// R280–R300: twins of BOOKING_NOTICE_OPTIONS, BOOKING_ADVANCE_OPTIONS and
// CHANGE_CUTOFF_OPTIONS in shared-types.
export const BOOKING_NOTICE_OPTIONS: readonly number[] = [
  0, 30, 60, 120, 180, 240, 720, 1440, 2880, 4320, 5760, 7200, 8640, 10080, 20160,
];
export const BOOKING_ADVANCE_OPTIONS: readonly number[] = [7, 14, 30, 60, 90, 180, 365];
/** Twin of noticeFitsAdvance: whether the notice (R280) leaves days to book before the horizon (R290). */
export const noticeFitsAdvance = (noticeMinutes: number, advanceDays: number): boolean => noticeMinutes < advanceDays * 1440;
export const CHANGE_CUTOFF_OPTIONS: readonly number[] = [0, 1, 2, 3, 6, 12, 24, 48];
/** R300: whether a visit starting then can still be changed or cancelled online. */
export const isBeforeCutoff = (startAt: Date, cutoffHours: number, now: Date): boolean =>
  now.getTime() < startAt.getTime() - cutoffHours * 3_600_000;

// R610: twin of REMINDER_HOURS_OPTIONS. 0 = off.
export const REMINDER_HOURS_OPTIONS: readonly number[] = [0, 2, 12, 24, 48];

// R630: twin of TRAVEL_BUFFER_OPTIONS; the last is the longest travel time anything is padded by.
export const TRAVEL_BUFFER_OPTIONS: readonly number[] = [0, 15, 30, 45, 60, 90];
export const MAX_TRAVEL_MINUTES = 90;

// R310: twins of MIN_PASSWORD_LENGTH and MAX_PASSWORD_BYTES.
export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_BYTES = 72;
