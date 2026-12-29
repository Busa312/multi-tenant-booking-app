"use client";

import { useEffect, useState } from "react";
import type { VisitPlace } from "@booking/shared-types";
import type { Translate } from "@/i18n/locales";
import { fetchOpenStarts } from "@/lib/actions";
import { todayInTimezone } from "@/lib/tenant-time";
import { BTN_BACK, BTN_NEXT, FOOTER, STATUS_TEXT, STEP, STEP_HEADING, STEP_HINT } from "@/lib/wizardClasses";
import { DayPicker } from "./DayPicker";
import { SlotGrid } from "./SlotGrid";

interface StepStartTimeProps {
  date: string;
  /** The start chosen, an ISO instant; null until then. */
  startAt: string | null;
  locationId: string | null;
  place: VisitPlace | null;
  /** R250: the visitor's own hold, so a time they're holding stays listed. */
  holdId: string | null;
  timezone: string;
  /** R280: the first day that can still be booked, given the salon\'s notice. */
  earliestDate: string;
  /** R290: the last day the salon takes online bookings for. */
  lastDate: string;
  locale: string;
  onPickDate: (date: string) => void;
  /** Days the business is closed — greyed out in the day picker. */
  isClosed: (date: string) => boolean;
  /** The day shown turned out to have no times at all (the wizard may move on to the next open day). */
  onNoTimes: () => void;
  onPickStart: (startAt: string) => void;
  /** R250: the time chosen went to someone else before it could be held. */
  slotTaken: boolean;
  /** Bumped to refetch the times — after a chosen one turned out to be taken. */
  slotsVersion: number;
  onNext: () => void;
  onBack?: () => void;
  t: Translate;
}

// R640: booking by time first — every start at which something can be booked.
// What fits it comes next; the time is held once that's chosen (R250).
export function StepStartTime({
  date,
  startAt,
  locationId,
  place,
  holdId,
  timezone,
  earliestDate,
  lastDate,
  locale,
  onPickDate,
  isClosed,
  onNoTimes,
  onPickStart,
  slotTaken,
  slotsVersion,
  onNext,
  onBack,
  t,
}: StepStartTimeProps) {
  const [starts, setStarts] = useState<string[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStarts(null);
    void fetchOpenStarts({
      date,
      locationId: locationId ?? undefined,
      place: place ?? undefined,
      holdId: holdId ?? undefined,
    }).then((result) => {
      if (cancelled) return;
      setStarts(result.ok ? result.starts : []);
      if (result.ok && result.starts.length === 0) onNoTimes();
    });
    return () => {
      cancelled = true;
    };
    // The hold is read when the day is fetched, not watched: taking one mustn't refetch the grid.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, locationId, place, slotsVersion]);

  return (
    <section className={STEP}>
      <h2 className={STEP_HEADING}>{t("booking.time.heading")}</h2>
      <p className={STEP_HINT}>{t("booking.start.timeFirstHint")}</p>

      <DayPicker
        date={date}
        today={todayInTimezone(timezone)}
        earliestDate={earliestDate}
        lastDate={lastDate}
        timezone={timezone}
        locale={locale}
        onPick={onPickDate}
        isClosed={isClosed}
        t={t}
      />

      {slotTaken && (
        <div className="alert alert-soft alert-warning" role="alert">
          {t("booking.time.taken")}
        </div>
      )}

      {starts === null ? (
        <p className={STATUS_TEXT}>
          <span className="loading loading-spinner loading-sm" aria-hidden="true" />
          {t("booking.time.loading")}
        </p>
      ) : starts.length === 0 ? (
        <p className={STATUS_TEXT}>{t("booking.time.noSlots")}</p>
      ) : (
        <SlotGrid
          startAts={starts}
          selectedStartAt={startAt}
          timezone={timezone}
          locale={locale}
          onPick={onPickStart}
          t={t}
        />
      )}

      <div className={FOOTER}>
        {onBack && (
          <button type="button" className={BTN_BACK} onClick={onBack}>
            {t("common.back")}
          </button>
        )}
        <button type="button" className={BTN_NEXT} onClick={onNext} disabled={startAt === null}>
          {t("common.next")}
        </button>
      </div>
    </section>
  );
}
