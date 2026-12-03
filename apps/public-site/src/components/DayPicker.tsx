"use client";

import { useState } from "react";
import { DATE_NAMES } from "@/i18n/dates";
import { isLocale, type Translate } from "@/i18n/locales";
import { addDays, formatDay } from "@/lib/tenant-time";
import { MonthCalendar } from "./MonthCalendar";

interface DayPickerProps {
  /** The chosen day, "YYYY-MM-DD" on the salon's calendar. */
  date: string;
  today: string;
  /** R290: the last day that can be booked online. */
  lastDate: string;
  timezone: string;
  locale: string;
  onPick: (date: string) => void;
  /** Days the business is closed (by its hours; today once it has closed) — greyed out, not pickable. */
  isClosed?: (date: string) => boolean;
  t: Translate;
}

const WEEK = 7;
const NAV = "btn btn-circle btn-ghost text-xl";

/** Whole days from one calendar date to another (both parse as UTC midnight). */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

// A week of days at a time, counted from today, so any day in the next week is
// one tap away and the arrows move a week rather than a day. The day's name
// opens a month calendar for a day further out; picking one folds it away.
// Used wherever a time is picked: the booking wizard and the reschedule dialog.
export function DayPicker({ date, today, lastDate, timezone, locale, onPick, isClosed = () => false, t }: DayPickerProps) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const names = DATE_NAMES[isLocale(locale) ? locale : "en"];
  const start = addDays(today, Math.floor(Math.max(0, daysBetween(today, date)) / WEEK) * WEEK);
  const days = Array.from({ length: WEEK }, (_, index) => addDays(start, index));

  // Same weekday in the neighbouring week, kept inside what can be booked.
  const shift = (weeks: number) => {
    const target = addDays(date, weeks * WEEK);
    onPick(target < today ? today : target > lastDate ? lastDate : target);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        {/* The week arrows give way to the month's own while the calendar is open */}
        <button
          type="button"
          className={`${NAV} ${calendarOpen ? "invisible" : ""}`}
          onClick={() => shift(-1)}
          disabled={start <= today}
          aria-label={t("booking.time.previousWeek")}
        >
          ‹
        </button>
        <div className="flex flex-1 justify-center">
          <button
            type="button"
            className="group btn btn-ghost gap-2 rounded-full px-4 text-base font-semibold"
            aria-expanded={calendarOpen}
            aria-label={`${formatDay(date, timezone, locale)}. ${t("booking.time.calendar")}`}
            onClick={() => setCalendarOpen((open) => !open)}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className="size-5 text-primary"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
              <path d="M3 8.5h14M7 2.75v3.5M13 2.75v3.5" />
            </svg>
            <span aria-live="polite">{formatDay(date, timezone, locale)}</span>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className="size-4 text-primary transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 7.5 10 12.5 15 7.5" />
            </svg>
          </button>
        </div>
        <button
          type="button"
          className={`${NAV} ${calendarOpen ? "invisible" : ""}`}
          onClick={() => shift(1)}
          disabled={addDays(start, WEEK) > lastDate}
          aria-label={t("booking.time.nextWeek")}
        >
          ›
        </button>
      </div>

      {calendarOpen ? (
        <MonthCalendar
          date={date}
          today={today}
          lastDate={lastDate}
          locale={locale}
          onPick={(day) => {
            setCalendarOpen(false);
            onPick(day);
          }}
          isClosed={isClosed}
          t={t}
        />
      ) : (
        <ul className="grid grid-cols-7 gap-1 sm:gap-2" role="radiogroup" aria-label={t("booking.time.dayLabel")}>
          {days.map((day) => (
            <li key={day}>
              <button
                type="button"
                role="radio"
                aria-checked={day === date}
                aria-label={isClosed(day) ? `${formatDay(day, timezone, locale)}, ${t("booking.time.closed")}` : formatDay(day, timezone, locale)}
                className="flex w-full cursor-pointer flex-col items-center gap-1 rounded-field border border-base-300 bg-base-100 py-2.5 transition-colors hover:border-base-content/40 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-base-300 aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-content motion-reduce:transition-none"
                disabled={day > lastDate || isClosed(day)}
                onClick={() => onPick(day)}
              >
                <span className="text-xs opacity-75">
                  {day === today ? t("booking.time.today") : names.weekdaysShort[new Date(Date.parse(day)).getUTCDay()]}
                </span>
                {/* Closed: struck through as well as greyed, so it doesn't read as just faint */}
              <span className={`text-lg leading-none font-bold tabular-nums ${isClosed(day) ? "line-through" : ""}`}>
                {Number(day.slice(8))}
              </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
