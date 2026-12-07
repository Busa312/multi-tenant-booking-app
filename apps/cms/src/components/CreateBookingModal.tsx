import { useEffect, useRef, useState, type FormEvent } from "react";
import { offeredAt } from "@booking/shared-types";
import type { BookingConflict, NoShowHistory, LocationSummary, ProfessionalSummary, ServiceSummary, VisitPlace } from "@booking/shared-types";
import { ApiError } from "@booking/api-client";
import { cachedApi } from "../lib/cache.js";
import { GEORGIA_CODE, withGeorgiaCode } from "../lib/formatPhone.js";
import { useI18n } from "../i18n/I18nContext.js";
import { useLocalizedName } from "../lib/useLocalizedName.js";
import { conflictsFromError, noShowHistoryFromError } from "../lib/bookingConflicts.js";
import { revealField } from "../lib/revealField.js";
import { Modal } from "./Modal.js";
import { DateInput } from "./DateInput.js";
import { SlotPicker } from "./SlotPicker.js";
import { BookingServiceRows } from "./BookingServiceRows.js";
import { BookingConflictNotice } from "./BookingConflictNotice.js";
import { HomeAddressFields, type HomeAddress } from "./HomeAddressFields.js";
import { Alert, Button, FormHeading, Field, Icon, InputGroup, Select, TextInput, Textarea } from "./ui/index.js";

/** The professional value meaning "anyone available" — the API's own word for it. */
const ANY_PROFESSIONAL = "any";

interface CreateBookingModalProps {
  services: ServiceSummary[];
  professionals: ProfessionalSummary[];
  // R150: active branches
  locations: LocationSummary[];
  /** R150: the branch the page is filtered to, so a new booking starts there. */
  defaultLocationId?: string | null;
  timezone: string;

  lockedProfessionalId: string | null;

  defaultDate: string;
  onClose: () => void;
  onCreated: (date: string) => void;
}

// R30: a booking taken over the phone or at the desk
export function CreateBookingModal({
  services,
  professionals,
  locations,
  defaultLocationId,
  timezone,
  lockedProfessionalId,
  defaultDate,
  onClose,
  onCreated,
}: CreateBookingModalProps) {
  const { t } = useI18n();
  const nameOf = useLocalizedName();
  const [professionalId, setProfessionalId] = useState(lockedProfessionalId ?? "");
  // R150: preselected when there is only one branch

  const [locationId, setLocationId] = useState(
    defaultLocationId ?? (locations.length === 1 ? (locations[0]?.id ?? "") : ""),
  );

  const [serviceIds, setServiceIds] = useState<string[]>([""]);
  // R630: where — asked only when both places have something to book; otherwise the one that does
  const placesOffered = (["business", "customer"] as const).filter((p) =>
    services.some((service) => service.isActive && offeredAt(service.place, p)),
  );
  const asksPlace = placesOffered.length > 1;
  const [place, setPlace] = useState<VisitPlace>(placesOffered[0] ?? "business");
  const [address, setAddress] = useState<HomeAddress>({ address: "", details: "", note: "" });
  const placeServices = services.filter((service) => offeredAt(service.place, place));
  const atBusiness = place === "business";
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState("");
  const [userName, setUserName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [conflicts, setConflicts] = useState<BookingConflict[] | null>(null);
  // R360: read from the same 409 as the conflicts, and shown with them
  const [conflictHistory, setConflictHistory] = useState<NoShowHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Once "Create booking" has been pressed, empty required fields are outlined
  // and named — and each clears as soon as it's filled.
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);

  // R60: the conflicts appear at the end of the form — brought into view, with "Book anyway" right below
  const conflictsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (conflicts) conflictsRef.current?.scrollIntoView({ block: "nearest" });
  }, [conflicts]);

  const chosenServiceIds = serviceIds.filter(Boolean);
  // R140: only professionals who perform *every* chosen service

  const selectableProfessionals = professionals.filter(
    (p) =>
      p.isActive &&
      chosenServiceIds.every((id) => p.serviceIds.includes(id)) &&
      // R180: at the chosen branch (R630: a home visit has none)

      (!atBusiness || !locationId || p.locationId === null || p.locationId === locationId),
  );
  const lockedProfessional = professionals.find((p) => p.id === lockedProfessionalId);
  // "Anyone available": the API gives the booking to whoever qualified is free then, fairly (R450)
  const anyone = professionalId === ANY_PROFESSIONAL;
  // The specific person chosen, if any — "anyone" narrows nothing
  const personId = anyone ? "" : professionalId;

  // What's still empty, in the order the form asks for it — the first is where
  // the form scrolls to, and only these are named.
  const missing: { id: string; label: string }[] = [
    ...(chosenServiceIds.length === 0
      ? [{ id: `booking-service-${Math.max(0, serviceIds.indexOf(""))}`, label: t("bookings.servicesLabel") }]
      : []),
    ...(atBusiness && locations.length > 1 && !locationId ? [{ id: "booking-location", label: t("bookings.locationLabel") }] : []),
    ...(!professionalId ? [{ id: "booking-professional", label: t("bookings.professionalLabel") }] : []),
    ...(!date ? [{ id: "booking-date", label: t("bookings.dateLabel") }] : []),
    ...(!time ? [{ id: "booking-time", label: t("bookings.fieldTime") }] : []),
    ...(!userName.trim() ? [{ id: "booking-name", label: t("bookings.nameLabel") }] : []),
    ...(!phoneNumber.trim() ? [{ id: "booking-phone", label: t("bookings.phoneLabel") }] : []),
    // R630
    ...(!atBusiness && !address.address.trim() ? [{ id: "booking-address", label: t("bookings.addressLabel") }] : []),
  ];
  const isMissing = (id: string) => attempted && missing.some((field) => field.id === id);
  const required = (id: string) => (isMissing(id) ? t("bookings.fieldRequired") : undefined);

  const noProfessionalForAll =
    chosenServiceIds.length > 0 && !lockedProfessionalId && selectableProfessionals.length === 0;

  function reset<T>(setter: (value: T) => void) {
    return (value: T) => {
      setConflicts(null);
      setError(null);
      setter(value);
    };
  }

  function handleServicesChange(next: string[]) {
    setConflicts(null);
    setError(null);
    setServiceIds(next);

    if (personId && !lockedProfessionalId) {
      const performed = professionals.find((p) => p.id === professionalId)?.serviceIds ?? [];
      if (!next.filter(Boolean).every((id) => performed.includes(id))) setProfessionalId("");
    }
  }

  // R630: one visit, one place — services not offered at the new place are dropped
  function handlePlaceChange(next: VisitPlace) {
    setConflicts(null);
    setError(null);
    setPlace(next);
    const kept = serviceIds.filter((id) => !id || services.some((s) => s.id === id && offeredAt(s.place, next)));
    setServiceIds(kept.length > 0 ? kept : [""]);
    setTime("");
  }

  function handleProfessionalChange(next: string) {
    setConflicts(null);
    if (next === ANY_PROFESSIONAL) {
      setProfessionalId(next);
      return;
    }

    const performed = professionals.find((p) => p.id === next)?.serviceIds ?? [];
    const kept = serviceIds.filter((id) => !id || performed.includes(id));
    setProfessionalId(next);
    setServiceIds(kept.length > 0 ? kept : [""]);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setAttempted(true);
    const first = missing[0];
    if (first) {
      revealField(first.id);
      return;
    }

    setSaving(true);
    try {
      await cachedApi.createAppointment({
        serviceIds: chosenServiceIds,
        professionalId,
        locationId: atBusiness ? locationId || undefined : undefined,
        // R630
        place,
        ...(atBusiness
          ? {}
          : {
              customerAddress: address.address.trim(),
              customerAddressDetails: address.details.trim() || undefined,
              customerAddressNote: address.note.trim() || undefined,
            }),
        date,
        time,
        userName: userName.trim(),
        phoneNumber: withGeorgiaCode(phoneNumber) ?? "",
        notes: notes.trim() || undefined,
        // R60: only ever true on the second attempt

        override: conflicts !== null,
      });
      onCreated(date);
    } catch (err) {
      const found = conflictsFromError(err);
      if (found) {
        setConflicts(found);
        setConflictHistory(noShowHistoryFromError(err));
      } else if (err instanceof ApiError && (err.body as { code?: unknown } | null)?.code === "nobody_free") {
        // "Anyone available", but nobody who does it is free then
        setError(t("bookings.errNobodyFree"));
      } else {
        setError(t("bookings.errCreate"));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={t("bookings.createTitle")}
      onClose={onClose}
      // Above the buttons, so it's seen wherever the form is scrolled to
      footerNote={
        attempted && missing.length > 0 ? (
          <p className="text-sm font-medium text-error">
            {t("bookings.errMissing", { fields: missing.map((field) => field.label).join(", ") })}
          </p>
        ) : error ? (
          <p className="text-sm font-medium text-error">{error}</p>
        ) : undefined
      }
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="booking-form" danger={conflicts !== null} disabled={saving}>
            {saving ? t("common.saving") : conflicts !== null ? t("bookings.bookAnyway") : t("bookings.book")}
          </Button>
        </>
      }
    >
      <form id="booking-form" onSubmit={handleSubmit} noValidate>
        {asksPlace && (
          <Field label={t("bookings.placeLabel")} htmlFor="booking-place">
            <Select
              id="booking-place"
              value={place}
              onChange={(next) => handlePlaceChange(next as VisitPlace)}
              options={[
                { value: "business", label: t("bookings.placeBusiness") },
                { value: "customer", label: t("bookings.placeCustomer") },
              ]}
            />
          </Field>
        )}
        <BookingServiceRows
          services={placeServices}
          value={serviceIds}
          professionalId={personId}
          professionalName={(() => {
            const chosen = professionals.find((p) => p.id === professionalId);
            return chosen ? nameOf(chosen.name, chosen.nameI18n) : undefined;
          })()}
          invalid={isMissing(`booking-service-${Math.max(0, serviceIds.indexOf(""))}`)}
          onChange={handleServicesChange}
        />

        {/* Where and who, side by side when both are asked. */}
        <div className={atBusiness && locations.length > 1 ? "grid gap-x-3 sm:grid-cols-2" : undefined}>
          {atBusiness && locations.length > 1 && (
            <Field label={t("bookings.locationLabel")} htmlFor="booking-location" error={required("booking-location")}>
              <Select
                id="booking-location"
                invalid={isMissing("booking-location")}
                value={locationId}
                onChange={(next) => {
                  setConflicts(null);
                  setError(null);
                  setLocationId(next);
                  if (!lockedProfessionalId) setProfessionalId("");
                  setTime("");
                }}
                placeholder={t("bookings.locationPlaceholder")}
                options={locations.map((location) => ({ value: location.id, label: nameOf(location.name, location.nameI18n) }))}
              />
            </Field>
          )}

          <Field label={t("bookings.professionalLabel")} htmlFor="booking-professional" error={required("booking-professional")}>
            {lockedProfessionalId ? (
              // R20: a professional books into their own calendar and no other

              <TextInput id="booking-professional" value={lockedProfessional ? nameOf(lockedProfessional.name, lockedProfessional.nameI18n) : ""} readOnly disabled />
            ) : (
              <Select
                id="booking-professional"
                invalid={isMissing("booking-professional")}
                value={professionalId}
                onChange={handleProfessionalChange}
                placeholder={t("bookings.professionalPlaceholder")}
                options={[
                  ...(selectableProfessionals.length > 0
                    ? [{ value: ANY_PROFESSIONAL, label: t("bookings.anyoneAvailable") }]
                    : []),
                  ...selectableProfessionals.map((p) => ({ value: p.id, label: nameOf(p.name, p.nameI18n) })),
                ]}
              />
            )}
          </Field>
        </div>

        <Field label={t("bookings.dateLabel")} htmlFor="booking-date" error={required("booking-date")}>
          <DateInput id="booking-date" value={date} onChange={reset(setDate)} invalid={isMissing("booking-date")} />
        </Field>

        {noProfessionalForAll && <Alert variant="warning">{t("bookings.noProfessionalForAll")}</Alert>}

        <SlotPicker
          serviceIds={chosenServiceIds}
          professionalId={professionalId}
          locationId={locationId}
          date={date}
          timezone={timezone}
          value={time}
          place={place}
          invalid={isMissing("booking-time")}
          onChange={reset(setTime)}
        />

        <FormHeading>{t("bookings.customer")}</FormHeading>
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Field label={t("bookings.nameLabel")} htmlFor="booking-name" error={required("booking-name")}>
            <TextInput
              id="booking-name"
              className={isMissing("booking-name") ? "input-error" : undefined}
              aria-invalid={isMissing("booking-name") || undefined}
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              placeholder={t("bookings.namePlaceholder")}
              required
            />
          </Field>
          {/* R270: no email — a phone is all a booking needs */}
          {/* The country code is fixed; a foreign number typed with its own "+…" is kept as typed */}
          <Field label={t("bookings.phoneLabel")} htmlFor="booking-phone" error={required("booking-phone")}>
            <InputGroup
              id="booking-phone"
              className={isMissing("booking-phone") ? "input-error" : undefined}
              aria-invalid={isMissing("booking-phone") || undefined}
              type="tel"
              leading={GEORGIA_CODE}
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="555 00 00 00"
              required
            />
          </Field>
        </div>
        {!atBusiness && (
          <HomeAddressFields
            value={address}
            onChange={setAddress}
            idPrefix="booking"
            addressInvalid={isMissing("booking-address")}
          />
        )}
        <Field label={t("bookings.notesLabel")} htmlFor="booking-notes">
          <Textarea
            id="booking-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t("bookings.notesPlaceholder")}
          />
        </Field>

        {/* R70: worth saying out loud */}
        <p className="mb-1 flex items-start gap-1.5 text-sm text-base-content/70">
          <Icon name="info" size={16} />
          {t("bookings.noNotificationHint")}
        </p>

        {conflicts && (
          <div ref={conflictsRef}>
            <BookingConflictNotice conflicts={conflicts} noShowHistory={conflictHistory} timezone={timezone} />
          </div>
        )}
      </form>
    </Modal>
  );
}
