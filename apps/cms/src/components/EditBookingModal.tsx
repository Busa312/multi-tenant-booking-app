import { useEffect, useRef, useState, type FormEvent } from "react";
import { offeredAt } from "@booking/shared-types";
import type {
  AppointmentSummary,
  BookingConflict,
  ProfessionalSummary,
  ServiceSummary,
} from "@booking/shared-types";
import { cachedApi } from "../lib/cache.js";
import { useI18n } from "../i18n/I18nContext.js";
import { useLocalizedName } from "../lib/useLocalizedName.js";
import { conflictsFromError } from "../lib/bookingConflicts.js";
import { revealField } from "../lib/revealField.js";
import { tenantDateString, tenantTimeString } from "../lib/tenantTime.js";
import { Modal } from "./Modal.js";
import { DateInput } from "./DateInput.js";
import { SlotPicker } from "./SlotPicker.js";
import { BookingServiceRows } from "./BookingServiceRows.js";
import { BookingConflictNotice } from "./BookingConflictNotice.js";
import { NoShowBadge } from "./NoShowBadge.js";
import { ConfirmedBadge } from "./ConfirmedBadge.js";
import { HomeAddressFields, type HomeAddress } from "./HomeAddressFields.js";
import { Alert, Button, Field, Select, TextInput } from "./ui/index.js";
import { customerName } from "../lib/customerName.js";

interface EditBookingModalProps {
  appointment: AppointmentSummary;
  services: ServiceSummary[];
  professionals: ProfessionalSummary[];
  timezone: string;

  lockedProfessionalId: string | null;
  onClose: () => void;
  onSaved: (date: string) => void;
}

// R80: change an existing booking's time
export function EditBookingModal({
  appointment,
  services,
  professionals,
  timezone,
  lockedProfessionalId,
  onClose,
  onSaved,
}: EditBookingModalProps) {
  const { t } = useI18n();
  const nameOf = useLocalizedName();
  const bookedServiceIds = appointment.services.map((line) => line.serviceId);
  const [date, setDate] = useState(tenantDateString(timezone, new Date(appointment.startAt)));
  const [time, setTime] = useState(tenantTimeString(appointment.startAt, timezone));
  const [professionalId, setProfessionalId] = useState(appointment.professionalId ?? "");
  const [serviceIds, setServiceIds] = useState<string[]>(bookedServiceIds);
  // R630: the booking keeps its place; a home visit's address can be corrected here
  const homeVisit = appointment.place === "customer";
  const bookedAddress: HomeAddress = {
    address: appointment.customerAddress ?? "",
    details: appointment.customerAddressDetails ?? "",
    note: appointment.customerAddressNote ?? "",
  };
  const [address, setAddress] = useState<HomeAddress>(bookedAddress);
  const addressChanged =
    homeVisit &&
    (address.address !== bookedAddress.address ||
      address.details !== bookedAddress.details ||
      address.note !== bookedAddress.note);
  // Services already on it stay, even if they've since moved place
  const placeServices = services.filter(
    (service) => offeredAt(service.place, appointment.place) || bookedServiceIds.includes(service.id),
  );
  const [conflicts, setConflicts] = useState<BookingConflict[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Once "Move" has been pressed, empty required fields are outlined and named
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const conflictsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (conflicts) conflictsRef.current?.scrollIntoView({ block: "nearest" });
  }, [conflicts]);

  const chosenServiceIds = serviceIds.filter(Boolean);
  // R140: only professionals who perform *every* service on the booking

  const selectableProfessionals = professionals.filter(
    (p) =>
      (p.isActive || p.id === appointment.professionalId) &&
      chosenServiceIds.every((id) => p.serviceIds.includes(id)) &&
      // R180: the appointment stays at its branch when it is re-timed

      (appointment.locationId === null ||
        p.id === appointment.professionalId ||
        p.locationId === null ||
        p.locationId === appointment.locationId),
  );
  const lockedProfessional = professionals.find((p) => p.id === lockedProfessionalId);
  const noProfessionalForAll =
    chosenServiceIds.length > 0 && !lockedProfessionalId && selectableProfessionals.length === 0;

  // What's still empty, in form order: the first is scrolled to, and only these are named
  const missing: { id: string; label: string }[] = [
    ...(chosenServiceIds.length === 0
      ? [{ id: `booking-service-${Math.max(0, serviceIds.indexOf(""))}`, label: t("bookings.servicesLabel") }]
      : []),
    ...(!professionalId ? [{ id: "edit-booking-professional", label: t("bookings.professionalLabel") }] : []),
    ...(!date ? [{ id: "edit-booking-date", label: t("bookings.dateLabel") }] : []),
    ...(!time ? [{ id: "booking-time", label: t("bookings.fieldTime") }] : []),
    ...(homeVisit && !address.address.trim() ? [{ id: "edit-booking-address", label: t("bookings.addressLabel") }] : []),
  ];
  const isMissing = (id: string) => attempted && missing.some((field) => field.id === id);
  const required = (id: string) => (isMissing(id) ? t("bookings.fieldRequired") : undefined);

  const servicesChanged =
    chosenServiceIds.length !== bookedServiceIds.length ||
    chosenServiceIds.some((id, index) => id !== bookedServiceIds[index]);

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
    if (professionalId && !lockedProfessionalId) {
      const performed = professionals.find((p) => p.id === professionalId)?.serviceIds ?? [];
      if (!next.filter(Boolean).every((id) => performed.includes(id))) setProfessionalId("");
    }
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
      await cachedApi.updateAppointment(appointment.id, {
        date,
        time,
        professionalId,
        ...(servicesChanged ? { serviceIds: chosenServiceIds } : {}),
        // R630: sent only when corrected; every segment of the visit follows
        ...(addressChanged
          ? {
              customerAddress: address.address.trim(),
              customerAddressDetails: address.details.trim() || null,
              customerAddressNote: address.note.trim() || null,
            }
          : {}),
        override: conflicts !== null,
      });
      onSaved(date);
    } catch (err) {
      const found = conflictsFromError(err);
      if (found) {
        setConflicts(found);
      } else {
        setError(t("bookings.errReschedule"));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={t("bookings.rescheduleTitle", { name: customerName(appointment, t) })}
      onClose={onClose}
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
          <Button type="submit" form="edit-booking-form" danger={conflicts !== null} disabled={saving}>
            {saving ? t("common.saving") : conflicts !== null ? t("bookings.moveAnyway") : t("bookings.move")}
          </Button>
        </>
      }
    >
      <form id="edit-booking-form" onSubmit={handleSubmit} noValidate>
        {/* R610: moving it clears this — the customer is asked again */}
        <ConfirmedBadge appointment={appointment} className="mb-4 block" />
        {/* R360 */}
        <NoShowBadge history={appointment.noShowHistory} className="mb-4" />
        <BookingServiceRows
          services={placeServices}
          value={serviceIds}
          professionalId={professionalId}
          professionalName={(() => {
            const chosen = professionals.find((p) => p.id === professionalId);
            return chosen ? nameOf(chosen.name, chosen.nameI18n) : undefined;
          })()}
          invalid={isMissing(`booking-service-${Math.max(0, serviceIds.indexOf(""))}`)}
          keepSelectable={bookedServiceIds}
          onChange={handleServicesChange}
        />

        <Field label={t("bookings.professionalLabel")} htmlFor="edit-booking-professional" error={required("edit-booking-professional")}>
          {lockedProfessionalId ? (
            <TextInput id="edit-booking-professional" value={lockedProfessional ? nameOf(lockedProfessional.name, lockedProfessional.nameI18n) : ""} readOnly disabled />
          ) : (
            <Select
              id="edit-booking-professional"
              invalid={isMissing("edit-booking-professional")}
              value={professionalId}
              onChange={reset(setProfessionalId)}
              placeholder={t("bookings.professionalPlaceholder")}
              options={selectableProfessionals.map((p) => ({ value: p.id, label: nameOf(p.name, p.nameI18n) }))}
            />
          )}
        </Field>

        <Field label={t("bookings.dateLabel")} htmlFor="edit-booking-date" error={required("edit-booking-date")}>
          <DateInput id="edit-booking-date" value={date} onChange={reset(setDate)} invalid={isMissing("edit-booking-date")} />
        </Field>

        {noProfessionalForAll && <Alert variant="warning">{t("bookings.noProfessionalForAll")}</Alert>}

        <SlotPicker
          serviceIds={chosenServiceIds}
          professionalId={professionalId}
          date={date}
          timezone={timezone}
          value={time}
          // R80: without this the appointment blocks its own slots

          appointmentId={appointment.id}
          place={appointment.place}
          invalid={isMissing("booking-time")}
          onChange={reset(setTime)}
        />

        {homeVisit && (
          <HomeAddressFields
            value={address}
            onChange={setAddress}
            idPrefix="edit-booking"
            addressInvalid={isMissing("edit-booking-address")}
          />
        )}

        {/* R110: this is the one visible consequence of changing a booking */}
        {appointment.hasMagicLink && <Alert variant="warning">{t("bookings.magicLinkWarning")}</Alert>}
        {/* R230: staff move one segment; the customer's other segments stay */}
        {appointment.visitId && <Alert variant="warning">{t("bookings.visitPartNote")}</Alert>}

        {conflicts && (
          <div ref={conflictsRef}>
            <BookingConflictNotice conflicts={conflicts} timezone={timezone} />
          </div>
        )}
      </form>
    </Modal>
  );
}
