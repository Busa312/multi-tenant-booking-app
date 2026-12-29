import { useState, type FormEvent } from "react";
import type { LocationSummary, ProfessionalSummary, Service } from "@booking/shared-types";
import { cachedApi } from "../lib/cache.js";
import { useI18n } from "../i18n/I18nContext.js";
import { useLocalizedForm } from "../lib/useLocalizedForm.js";
import { contentLocaleName } from "../lib/contentLocaleName.js";
import { useLocalizedName } from "../lib/useLocalizedName.js";
import { Modal } from "./Modal.js";
import { LocalizedField } from "./LocalizedField.js";
import { TranslationStatus } from "./TranslationStatus.js";
import { ContentLocaleSelect } from "./ContentLocaleSelect.js";
import { Alert, Button, Checkbox, GroupLabel, Field, Select } from "./ui/index.js";

export function EditProfessionalModal({
  target,
  services,
  locales,
  locations,
  onClose,
  onSaved,
}: {
  target: ProfessionalSummary | "new";
  services: Service[];
  /** Tenant content locales, first entry = default. */
  locales: string[];

  locations: LocationSummary[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const nameOf = useLocalizedName();
  const isNew = target === "new";
  // R700: a person's name is spelled in the other alphabets, not translated
  const form = useLocalizedForm({
    locales,
    fields: { name: { kind: "name", value: isNew ? "" : target.name, i18n: isNew ? null : target.nameI18n } },
    autoTranslated: isNew ? undefined : target.autoTranslated,
  });
  const [nameMissing, setNameMissing] = useState(false);
  // R180: "" means every location
  const [locationId, setLocationId] = useState(isNew ? "" : (target.locationId ?? ""));
  const [serviceIds, setServiceIds] = useState<string[]>(isNew ? [] : target.serviceIds);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleService(id: string) {
    setServiceIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      // R700: translations still running are waited for; one that fails is said before saving without it
      const { text, refused } = await form.settle();
      if (refused) {
        setError(t(refused));
        return;
      }
      setNameMissing(!text.value.name);
      if (!text.value.name) {
        form.setLocale(form.mainLocale);
        return;
      }
      const payload = {
        name: text.value.name,
        nameI18n: text.i18n.name,
        autoTranslated: text.autoTranslated,
        locationId: locationId || null,
        serviceIds,
      };
      if (isNew) {
        await cachedApi.createProfessional(payload);
      } else {
        await cachedApi.updateProfessional(target.id, payload);
      }
      onSaved();
    } catch {
      setError(t("professionals.errSave"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={isNew ? t("professionals.editTitleNew") : t("professionals.editTitleEdit")}
      onClose={onClose}
      headerAction={<ContentLocaleSelect locales={locales} value={form.locale} onChange={form.setLocale} />}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="professional-form" disabled={saving}>
            {saving ? t("common.saving") : isNew ? t("common.create") : t("common.save")}
          </Button>
        </>
      }
    >
      <form id="professional-form" onSubmit={handleSubmit} noValidate>
        <TranslationStatus translation={form.translation} />
        <LocalizedField
          id="prof-name"
          label={t("professionals.nameLabel")}
          field={form.field("name")}
          placeholder={t("professionals.namePlaceholder")}
        />
        {nameMissing && (
          <Alert className="-mt-2 mb-4 py-2">
            {t(form.shown("name") ? "translation.errMain" : "services.errNameRequired", {
              language: contentLocaleName(form.mainLocale),
            })}
          </Alert>
        )}

        {locations.length > 0 && (
          <Field label={t("professionals.locationLabel")} htmlFor="prof-location">
            <Select
              id="prof-location"
              value={locationId}
              onChange={setLocationId}
              options={[
                // R180: the empty value is a real choice ("everywhere")

                { value: "", label: t("professionals.locationAny") },
                ...locations.map((location) => ({ value: location.id, label: nameOf(location.name, location.nameI18n) })),
              ]}
            />
          </Field>
        )}

        <GroupLabel>{t("professionals.servicesPerformed")}</GroupLabel>
        {services.length === 0 && (
          <p className="mb-3 text-sm text-base-content/70">{t("professionals.noServicesCreated")}</p>
        )}
        {services.length > 0 && (
          <div className="mb-1.5 rounded-field border border-base-300 px-3 py-1.5">
            {services.map((s) => (
              <Checkbox key={s.id} checked={serviceIds.includes(s.id)} onChange={() => toggleService(s.id)}>
                {nameOf(s.name, s.nameI18n)}
              </Checkbox>
            ))}
          </div>
        )}

        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}
