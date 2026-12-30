import { useState, type FormEvent } from "react";
import type { LocationSummary } from "@booking/shared-types";
import { cachedApi } from "../lib/cache.js";
import { locationLimitFromError } from "../lib/planLimit.js";
import { GEORGIA_CODE, withGeorgiaCode, withoutGeorgiaCode } from "../lib/formatPhone.js";
import { useI18n } from "../i18n/I18nContext.js";
import { useLocalizedForm } from "../lib/useLocalizedForm.js";
import { contentLocaleName } from "../lib/contentLocaleName.js";
import { Modal } from "./Modal.js";
import { PlanLimitAlert } from "./PlanLimitAlert.js";
import { LocalizedField } from "./LocalizedField.js";
import { TranslationStatus } from "./TranslationStatus.js";
import { ContentLocaleSelect } from "./ContentLocaleSelect.js";
import { LocationMapPicker, type LatLng } from "./LocationMapPicker.js";
import { Alert, Button, Field, InputGroup } from "./ui/index.js";

interface EditLocationModalProps {
  target: LocationSummary | "new";

  locales: string[];
  onClose: () => void;
  onSaved: () => void;
}

function validate(name: string, addressLine: string, latitude: string, longitude: string): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!name.trim()) errors.name = "locations.errNameRequired";
  if (!addressLine.trim()) errors.addressLine = "locations.errAddressRequired";

  const hasLat = latitude.trim() !== "";
  const hasLng = longitude.trim() !== "";
  if (hasLat !== hasLng) {
    errors.coordinates = "locations.errCoordinatePair";
  } else if (hasLat) {
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) errors.coordinates = "locations.errLatitudeRange";
    else if (!Number.isFinite(lng) || lng < -180 || lng > 180) errors.coordinates = "locations.errLongitudeRange";
  }
  return errors;
}

export function EditLocationModal({ target, locales, onClose, onSaved }: EditLocationModalProps) {
  const { t } = useI18n();
  const isNew = target === "new";

  // R160/R700: the city goes with the address line, so the two read as one address in every language
  const form = useLocalizedForm({
    locales,
    fields: {
      name: { value: isNew ? "" : target.name, i18n: isNew ? null : target.nameI18n },
      addressLine: { value: isNew ? "" : target.addressLine, i18n: isNew ? null : target.addressLineI18n },
      city: { value: isNew ? "" : (target.city ?? ""), i18n: isNew ? null : target.cityI18n },
    },
    autoTranslated: isNew ? undefined : target.autoTranslated,
  });
  const [phone, setPhone] = useState(isNew ? "" : withoutGeorgiaCode(target.phone ?? ""));
  const [latitude, setLatitude] = useState(isNew ? "" : (target.latitude ?? ""));
  const [longitude, setLongitude] = useState(isNew ? "" : (target.longitude ?? ""));

  // Set by the map pin; kept as the strings the API takes (Decimal(9,6)).
  const pinned: LatLng | null =
    latitude && longitude ? { lat: Number(latitude), lng: Number(longitude) } : null;

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // R540: the plan's location limit, when that's why the save was refused
  const [planLimit, setPlanLimit] = useState<number | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setPlanLimit(null);

    setSaving(true);
    try {
      // R700: translations still running are waited for; one that fails is said before saving without it
      const { text, refused } = await form.settle();
      if (refused) {
        setError(t(refused));
        return;
      }
      const errors = validate(text.value.name, text.value.addressLine, latitude, longitude);
      setFieldErrors(errors);
      if (Object.keys(errors).length > 0) {
        if (errors.name || errors.addressLine) form.setLocale(form.mainLocale);
        return;
      }

      const payload = {
        name: text.value.name,
        nameI18n: text.i18n.name,
        addressLine: text.value.addressLine,
        addressLineI18n: text.i18n.addressLine,
        city: text.value.city || null,
        cityI18n: text.i18n.city,
        autoTranslated: text.autoTranslated,
        phone: withGeorgiaCode(phone),
        latitude: latitude.trim() || null,
        longitude: longitude.trim() || null,
      };

      if (isNew) {
        await cachedApi.createLocation(payload);
      } else {
        await cachedApi.updateLocation(target.id, payload);
      }
      onSaved();
    } catch (err) {
      const limit = locationLimitFromError(err);
      if (limit === null) setError(t("locations.errSave"));
      else setPlanLimit(limit);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={isNew ? t("locations.editTitleNew") : t("locations.editTitleEdit")}
      onClose={onClose}
      headerAction={<ContentLocaleSelect locales={locales} value={form.locale} onChange={form.setLocale} />}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="location-form" disabled={saving}>
            {saving ? t("common.saving") : isNew ? t("common.create") : t("common.save")}
          </Button>
        </>
      }
    >
      <form id="location-form" onSubmit={handleSubmit} noValidate>
        <TranslationStatus translation={form.translation} />
        <LocalizedField
          id="location-name"
          label={t("locations.nameLabel")}
          field={form.field("name")}
          placeholder={t("locations.namePlaceholder")}
        />
        {fieldErrors.name && (
          <Alert className="-mt-2 mb-4 py-2">
            {t(form.shown("name") ? "translation.errMain" : "locations.errNameRequired", {
              language: contentLocaleName(form.mainLocale),
            })}
          </Alert>
        )}

        <LocalizedField
          id="location-address"
          label={t("locations.addressLabel")}
          field={form.field("addressLine")}
          placeholder={t("locations.addressPlaceholder")}
        />
        {fieldErrors.addressLine && (
          <Alert className="-mt-2 mb-4 py-2">
            {t(form.shown("addressLine") ? "translation.errMain" : "locations.errAddressRequired", {
              language: contentLocaleName(form.mainLocale),
            })}
          </Alert>
        )}

        <div className="grid gap-x-3 sm:grid-cols-2">
          <LocalizedField id="location-city" label={t("locations.cityLabel")} field={form.field("city")} />

          <Field label={t("locations.phoneLabel")} htmlFor="location-phone">
            {/* The country code is fixed: only the number after it is typed */}
            <InputGroup
              id="location-phone"
              type="tel"
              leading={GEORGIA_CODE}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="555 00 00 00"
            />
          </Field>
        </div>

        <LocationMapPicker
          value={pinned}
          onChange={(next) => {
            setLatitude(next ? next.lat.toFixed(6) : "");
            setLongitude(next ? next.lng.toFixed(6) : "");
          }}
          initialQuery={[form.shown("addressLine"), form.shown("city")].filter(Boolean).join(", ")}
        />
        {fieldErrors.coordinates && <Alert className="py-2">{t(fieldErrors.coordinates)}</Alert>}

        {error && <Alert>{error}</Alert>}
        {planLimit !== null && <PlanLimitAlert limit={planLimit} />}
      </form>
    </Modal>
  );
}
