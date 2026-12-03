import { useEffect, useState } from "react";
import type { AvailabilitySlot, VisitPlace } from "@booking/shared-types";
import { cachedApi } from "../lib/cache.js";
import { useI18n } from "../i18n/I18nContext.js";
import { cx } from "../lib/cx.js";
import { formatTimeLabel, tenantTimeString } from "../lib/tenantTime.js";
import { GroupLabel, Field, TextInput } from "./ui/index.js";

interface SlotPickerProps {
  /** Empty until picked — slots can't be computed without these and a date. */
  serviceIds: string[];
  /** A professional id, or "any": the times anyone qualified is free (each listed once). */
  professionalId: string;
  /** R150: with "any", only professionals at this branch. */
  locationId?: string;
  /** Tenant-local "YYYY-MM-DD". */
  date: string;
  timezone: string;
  /** Tenant-local "HH:mm", or "" while nothing is picked. */
  value: string;
  /**
   * Set when re-timing an existing appointment, so the API doesn't count it as
   * occupying its own slot (R80) and measures it by its booked duration.
   */
  appointmentId?: string;
  /** R630: a home visit's times keep travel free around them. */
  place?: VisitPlace;
  /** No time picked and one is required — the time field is outlined, with a note. */
  invalid?: boolean;
  onChange: (time: string) => void;
}

/** The professional value meaning "anyone available". */
const ANY = "any";

// Parts of the day on the salon's clock; a part ends where the next begins.
const PARTS = [
  { key: "morning", before: 12 },
  { key: "afternoon", before: 17 },
  { key: "evening", before: 24 },
] as const;
// Below this many slots the list is short enough to scan without headings.
const GROUP_FROM = 9;

/**
 * R50: the professional's genuinely open slots, straight from the availability
 * service the public site uses — the default path for picking a time.
 *
 * R60: the free-text time below them is the override path. It stays visible
 * rather than hidden behind a toggle because a phone booking often *starts* from
 * "can you fit me in at six?" — the warning on submit is what makes taking a
 * closed slot deliberate, not a hidden control.
 */
export function SlotPicker({
  serviceIds,
  professionalId,
  locationId,
  date,
  timezone,
  value,
  appointmentId,
  place = "business",
  invalid = false,
  onChange,
}: SlotPickerProps) {
  const { t, lang } = useI18n();
  const [slots, setSlots] = useState<AvailabilitySlot[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Depended on as a string, not as the array: the parent builds a fresh array
  // every render, so an array in the dep list would be a new reference each
  // time and this effect would refetch forever.
  const key = serviceIds.filter(Boolean).join(",");
  const incomplete = !key || !professionalId || !date;

  useEffect(() => {
    let current = true;
    setSlots(null);
    setError(null);
    if (incomplete) {
      return undefined;
    }
    cachedApi
      .listAppointmentAvailability({
        serviceIds: key.split(","),
        ...(professionalId === ANY ? { locationId: place === "customer" ? undefined : locationId || undefined } : { professionalId }),
        date,
        appointmentId,
        place,
      })
      .then((result) => {
        // A stale response from an earlier service/date must not overwrite the
        // list for the selection the user is now looking at. With "any", a time
        // two people are free at comes back twice — listed once.
        if (current) setSlots(result.filter((slot, index) => result.findIndex((other) => other.startAt === slot.startAt) === index));
      })
      .catch(() => {
        if (current) setError(t("bookings.errSlots"));
      });
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, professionalId, locationId, date, appointmentId, place, incomplete]);

  return (
    <div className="mb-1">
      <GroupLabel>{t("bookings.openSlots")}</GroupLabel>
      {incomplete && <p className="mb-3 text-sm text-base-content/70">{t("bookings.slotsNeedSelection")}</p>}
      {!incomplete && error && <p className="mb-3 text-sm text-error">{error}</p>}
      {!incomplete && !error && slots === null && <p className="mb-3 flex items-center gap-2 text-sm text-base-content/70">
          <span className="loading loading-spinner loading-xs" aria-hidden="true" />
          {t("common.loading")}
        </p>}
      {!error && slots?.length === 0 && <p className="mb-3 text-sm text-base-content/70">{t("bookings.noSlots")}</p>}

      {/* A day of 15-minute slots is ~35 buttons: grouped by part of the day,
          and part of the form's own scroll — never a scroll box inside it. */}
      {slots && slots.length > 0 && (
        <div className="mb-3 flex flex-col gap-3">
          {groupSlots(slots, timezone).map((group) => (
            <div key={group.key}>
              {slots.length >= GROUP_FROM && (
                <p className="mb-1.5 text-sm text-base-content/70">{t(`bookings.${group.key}`)}</p>
              )}
              <div className="flex flex-wrap gap-1.5 p-0.5">
                {group.slots.map((slot) => {
                  const time = tenantTimeString(slot.startAt, timezone);
                  return (
                    <button
                      key={slot.startAt}
                      type="button"
                      aria-pressed={time === value}
                      className={cx(
                        "btn px-3 font-medium tabular-nums btn-sm",
                        time === value ? "btn-primary" : "border-base-300 bg-base-100 hover:border-primary hover:bg-base-100",
                      )}
                      onClick={() => onChange(time)}
                    >
                      {formatTimeLabel(slot.startAt, timezone, lang)}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <Field
        label={t("bookings.timeLabel")}
        htmlFor="booking-time"
        className="max-w-44"
        error={invalid ? t("bookings.fieldRequired") : undefined}
      >
        <TextInput
          id="booking-time"
          type="time"
          className={invalid ? "input-error" : undefined}
          aria-invalid={invalid || undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
        />
      </Field>
    </div>
  );
}

/** The slots under morning / afternoon / evening, by the salon's clock; empty parts left out. */
function groupSlots(slots: AvailabilitySlot[], timezone: string) {
  return PARTS.map((part, index) => {
    const from = PARTS[index - 1]?.before ?? 0;
    return {
      key: part.key,
      slots: slots.filter((slot) => {
        const hour = Number(tenantTimeString(slot.startAt, timezone).slice(0, 2));
        return hour >= from && hour < part.before;
      }),
    };
  }).filter((group) => group.slots.length > 0);
}
