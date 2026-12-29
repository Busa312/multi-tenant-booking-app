"use client";

import { useState } from "react";
import { DATE_NAMES } from "@/i18n/dates";
import { isLocale, type Translate } from "@/i18n/locales";

interface MonthCalendarProps {
  /** The chosen day, "YYYY-MM-DD" on the salon's calendar. */
  date: string;
  today: string;
  /** R290: the last day that can be booked online. */
  lastDate: string;
  locale: string;
  onPick: (date: string) => void;
  /** Days with nothing to book (closed, or sooner than the notice) — greyed out and struck through, not pickable. */
  isClosed?: (date: string) => boolean;
  t: Translate;
}

const NAV = "btn btn-circle btn-ghost text-xl";
// Weeks start on Monday, as calendars do in Georgia and Russia (and in most of Europe).
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0] as const;

const pad = (value: number) => String(value).padStart(2, "0");
/** "YYYY-MM" of a calendar date. */
const monthOf = (date: string) => date.slice(0, 7);

function shiftMonth(month: string, by: number): string {
  const [year, index] = month.split("-").map(Number);
  const at = new Date(Date.UTC(year ?? 1970, (index ?? 1) - 1 + by, 1));
  return `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}`;
}

// A whole month to pick from, for a day beyond the week strip. The days that
// can't be booked online (before today, past the salon's horizon) are shown
// but can't be picked.
export function MonthCalendar({ date, today, lastDate, locale, onPick, isClosed = () => false, t }: MonthCalendarProps) {
  const lang = isLocale(locale) ? locale : "en";
  const names = DATE_NAMES[lang];
  const [month, setMonth] = useState(() => monthOf(date));

  const [year, monthIndex] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year ?? 1970, (monthIndex ?? 1) - 1, 1));
  const length = new Date(Date.UTC(year ?? 1970, monthIndex ?? 1, 0)).getUTCDate();
  // Blank cells before the 1st, so it lands under its weekday
  const leading = (first.getUTCDay() + 6) % 7;
  const days = Array.from({ length }, (_, index) => `${month}-${pad(index + 1)}`);
  const monthName = names.months[first.getUTCMonth()] ?? "";
  // Georgian writes "დეკემბერი, 2026"; English and Russian "December 2026"
  const heading = lang === "ka" ? `${monthName}, ${year}` : `${monthName} ${year}`;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-2 rounded-box bg-base-200 p-3 sm:p-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={NAV}
          onClick={() => setMonth(shiftMonth(month, -1))}
          disabled={month <= monthOf(today)}
          aria-label={t("booking.time.previousMonth")}
        >
          ‹
        </button>
        <p className="flex-1 text-center font-semibold" aria-live="polite">
          {heading}
        </p>
        <button
          type="button"
          className={NAV}
          onClick={() => setMonth(shiftMonth(month, 1))}
          disabled={shiftMonth(month, 1) > monthOf(lastDate)}
          aria-label={t("booking.time.nextMonth")}
        >
          ›
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1" role="radiogroup" aria-label={heading}>
        {MONDAY_FIRST.map((weekday) => (
          <span key={weekday} className="py-1 text-center text-xs text-base-content/65" aria-hidden="true">
            {names.weekdaysShort[weekday]}
          </span>
        ))}
        {Array.from({ length: leading }, (_, index) => (
          <span key={`blank-${index}`} aria-hidden="true" />
        ))}
        {days.map((day) => {
          const closed = isClosed(day);
          const bookable = day >= today && day <= lastDate && !closed;
          const weekday = names.weekdays[new Date(Date.parse(day)).getUTCDay()] ?? "";
          return (
            <button
              key={day}
              type="button"
              role="radio"
              aria-checked={day === date}
              aria-current={day === today ? "date" : undefined}
              aria-label={`${weekday}, ${Number(day.slice(8))} ${monthName}${closed && day >= today ? `, ${t("booking.time.closed")}` : ""}`}
              className="relative mx-auto flex size-11 cursor-pointer items-center justify-center rounded-full font-medium tabular-nums transition-colors hover:bg-base-300 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent aria-checked:bg-primary aria-checked:text-primary-content aria-checked:hover:bg-primary motion-reduce:transition-none"
              disabled={!bookable}
              onClick={() => onPick(day)}
            >
              <span className={closed && day >= today ? "line-through" : undefined}>{Number(day.slice(8))}</span>
              {/* Today: a dot under the number, in whatever colour the number is */}
              {day === today && <span className="absolute bottom-1.5 size-1 rounded-full bg-current" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
