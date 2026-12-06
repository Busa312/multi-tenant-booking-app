import type { OpeningHours } from "@booking/shared-types";
import { addDays } from "./tenant-time";

const weekdayOf = (date: string): number => new Date(Date.parse(date)).getUTCDay();

/**
 * Whether the business is closed all of `date`, by its weekly opening hours —
 * or, for today, already closed for the day (`nowClock` is "HH:mm" on its
 * clock). Without any hours nothing is marked closed: better to ask the API
 * than to hide a day that might have times. Days off for holidays aren't in
 * the weekly hours; a day like that simply shows no times.
 */
export function isClosedOn(date: string, hours: readonly OpeningHours[], today: string, nowClock: string): boolean {
  if (hours.length === 0) return false;
  const day = hours.filter((window) => window.dayOfWeek === weekdayOf(date));
  if (day.length === 0) return true;
  return date === today && day.every((window) => window.closes <= nowClock);
}

/** The first day from `from` (to `lastDate`) the business is open; `from` itself if none is. */
export function firstOpenDay(from: string, lastDate: string, isClosed: (date: string) => boolean): string {
  for (let date = from; date <= lastDate; date = addDays(date, 1)) {
    if (!isClosed(date)) return date;
  }
  return from;
}
