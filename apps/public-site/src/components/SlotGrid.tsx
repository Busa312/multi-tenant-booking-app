"use client";

import type { Translate } from "@/i18n/locales";
import { formatTime, wallClock } from "@/lib/tenant-time";

interface SlotGridProps {
  /** Bookable start times (ISO instants), one per button. */
  startAts: string[];
  selectedStartAt: string | null;
  timezone: string;
  locale: string;
  onPick: (startAt: string) => void;
  t: Translate;
}

// Parts of the day on the salon's clock: a part ends where the next begins.
const PARTS = [
  { key: "morning", before: 12 },
  { key: "afternoon", before: 17 },
  { key: "evening", before: 24 },
] as const;

// Below this many times the list is short enough to scan without headings.
const GROUP_FROM = 9;

// Times grouped under morning / afternoon / evening, so a full day of slots
// reads as three short lists rather than one wall of buttons.
export function SlotGrid({ startAts, selectedStartAt, timezone, locale, onPick, t }: SlotGridProps) {
  const grouped = PARTS.map((part, index) => {
    const from = PARTS[index - 1]?.before ?? 0;
    return {
      key: part.key,
      startAts: startAts.filter((startAt) => {
        const hour = Number(wallClock(startAt, timezone).slice(0, 2));
        return hour >= from && hour < part.before;
      }),
    };
  }).filter((group) => group.startAts.length > 0);
  const labelled = startAts.length >= GROUP_FROM && grouped.length > 1;

  return (
    <div className="flex flex-col gap-4" role="radiogroup" aria-label={t("booking.time.heading")}>
      {grouped.map((group) => (
        <div key={group.key} className="flex flex-col gap-2">
          {labelled && <h3 className="text-sm font-semibold text-base-content/65">{t(`booking.time.${group.key}`)}</h3>}
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
            {group.startAts.map((startAt) => (
              <li key={startAt}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={startAt === selectedStartAt}
                  className="btn w-full border-base-300 bg-base-100 font-medium tabular-nums hover:border-primary aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-content"
                  onClick={() => onPick(startAt)}
                >
                  {formatTime(startAt, timezone, locale)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
