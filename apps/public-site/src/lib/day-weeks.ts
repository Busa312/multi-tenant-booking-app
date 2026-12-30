import { addDays } from "./tenant-time";

// The day picker's weeks: seven days at a time, counted from today. Dates are
// "YYYY-MM-DD" on the salon's calendar, which sort as text.

const WEEK = 7;

/** Whole days from one calendar date to another (both parse as UTC midnight). */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** The first day of the week `date` is shown in. */
export function weekStart(date: string, today: string): string {
  return addDays(today, Math.floor(Math.max(0, daysBetween(today, date)) / WEEK) * WEEK);
}

export function weekDays(start: string): string[] {
  return Array.from({ length: WEEK }, (_, index) => addDays(start, index));
}

/** R280: whether the week before has a day late enough to book. */
export const hasEarlierWeek = (start: string, earliestDate: string): boolean => start > earliestDate;

/** R290 */
export const hasLaterWeek = (start: string, lastDate: string): boolean => addDays(start, WEEK) <= lastDate;

/** The same weekday `weeks` away, kept between the first and the last day that can be booked (R280/R290). */
export function shiftWeeks(date: string, weeks: number, earliestDate: string, lastDate: string): string {
  const target = addDays(date, weeks * WEEK);
  if (target < earliestDate) return earliestDate;
  return target > lastDate ? lastDate : target;
}
