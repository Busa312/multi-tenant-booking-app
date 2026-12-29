import { useState, type FormEvent } from "react";
import type { ProfessionalSummary, ServiceCategory, ServicePlace, ServiceSummary } from "@booking/shared-types";
import { cachedApi } from "../lib/cache.js";
import { useI18n } from "../i18n/I18nContext.js";
import { useLocalizedForm } from "../lib/useLocalizedForm.js";
import { contentLocaleName } from "../lib/contentLocaleName.js";
import { useLocalizedName } from "../lib/useLocalizedName.js";
import { Modal } from "./Modal.js";
import { LocalizedField } from "./LocalizedField.js";
import { TranslationStatus } from "./TranslationStatus.js";
import { ContentLocaleSelect } from "./ContentLocaleSelect.js";
import { Alert, Button, Checkbox, GroupLabel, Field, Select, TextInput } from "./ui/index.js";

interface EditServiceModalProps {
  target: ServiceSummary | "new";
  professionals: ProfessionalSummary[];

  locales: string[];
  /** R510: the salon's categories; with none, the form doesn't ask. */
  categories?: ServiceCategory[];
  /** R510: where a new service starts. */
  defaultCategoryId?: string | null;
  onClose: () => void;
  onSaved: (saved: ServiceSummary) => void;
}

function validate(name: string, durationMinutes: string, price: string): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!name.trim()) errors.name = "services.errNameRequired";

  const duration = Number(durationMinutes);
  if (!durationMinutes.trim() || !Number.isInteger(duration) || duration <= 0) {
    errors.durationMinutes = "services.errDurationPositive";
  }

  const parsedPrice = Number(price);
  if (!price.trim() || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
    errors.price = "services.errPricePositive";
  }
  return errors;
}

export function EditServiceModal({
  target,
  professionals,
  locales,
  categories = [],
  defaultCategoryId = null,
  onClose,
  onSaved,
}: EditServiceModalProps) {
  const { t } = useI18n();
  const nameOf = useLocalizedName();
  const isNew = target === "new";
  // R160/R700: the name and description in every language, one of them in view
  const form = useLocalizedForm({
    locales,
    fields: {
      name: { value: isNew ? "" : target.name, i18n: isNew ? null : target.nameI18n },
      description: {
        value: isNew ? "" : (target.description ?? ""),
        i18n: isNew ? null : target.descriptionI18n,
        maxLength: 2000,
      },
    },
    autoTranslated: isNew ? undefined : target.autoTranslated,
  });
  const [durationMinutes, setDurationMinutes] = useState(isNew ? "" : String(target.durationMinutes));
  const [price, setPrice] = useState(isNew ? "" : target.price);
  // R520
  const [priceFrom, setPriceFrom] = useState(isNew ? false : target.priceFrom);
  // R510: "" = no category
  const [categoryId, setCategoryId] = useState(isNew ? (defaultCategoryId ?? "") : (target.categoryId ?? ""));
  const [professionalIds, setProfessionalIds] = useState<string[]>(isNew ? [] : target.professionalIds);
  // R630
  const [place, setPlace] = useState<ServicePlace>(isNew ? "business" : target.place);
  const [homeVisitFeeApplies, setHomeVisitFeeApplies] = useState(isNew ? true : target.homeVisitFeeApplies);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const assignable = professionals.filter((p) => p.isActive || professionalIds.includes(p.id));

  function toggleProfessional(id: string) {
    setProfessionalIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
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
      const errors = validate(text.value.name, durationMinutes, price);
      setFieldErrors(errors);
      if (Object.keys(errors).length > 0) {
        // The main language is the one every other falls back to
        if (errors.name) form.setLocale(form.mainLocale);
        return;
      }

      const payload = {
        name: text.value.name,
        nameI18n: text.i18n.name,
        description: text.value.description || null,
        descriptionI18n: text.i18n.description,
        autoTranslated: text.autoTranslated,
        durationMinutes: Number(durationMinutes),
        price: price.trim(),
        priceFrom,
        ...(categories.length > 0 ? { categoryId: categoryId || null } : {}),
        professionalIds,
        place,
        homeVisitFeeApplies,
      };

      const saved = isNew
        ? await cachedApi.createService(payload)
        : await cachedApi.updateService(target.id, payload);
      onSaved(saved);
    } catch {
      setError(t("services.errSave"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={isNew ? t("services.editTitleNew") : t("services.editTitleEdit")}
      onClose={onClose}
      headerAction={<ContentLocaleSelect locales={locales} value={form.locale} onChange={form.setLocale} />}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="service-form" disabled={saving}>
            {saving ? t("common.saving") : isNew ? t("common.create") : t("common.save")}
          </Button>
        </>
      }
    >
      <form id="service-form" onSubmit={handleSubmit} noValidate>
        <TranslationStatus translation={form.translation} />
        <LocalizedField
          id="service-name"
          label={t("services.nameLabel")}
          field={form.field("name")}
          placeholder={t("services.namePlaceholder")}
        />
        {fieldErrors.name && (
          <Alert className="-mt-2 mb-4 py-2">
            {t(form.shown("name") ? "translation.errMain" : "services.errNameRequired", {
              language: contentLocaleName(form.mainLocale),
            })}
          </Alert>
        )}

        <LocalizedField
          id="service-description"
          label={t("services.descriptionLabel")}
          field={form.field("description")}
          placeholder={t("services.descriptionPlaceholder")}
          multiline
        />

        {/* R510 */}
        {categories.length > 0 && (
          <Field label={t("services.categoryLabel")} htmlFor="service-category">
            <Select
              id="service-category"
              value={categoryId}
              onChange={setCategoryId}
              options={[
                { value: "", label: t("services.noCategory") },
                ...categories.map((category) => ({ value: category.id, label: nameOf(category.name, category.nameI18n) })),
              ]}
            />
          </Field>
        )}

        <div className="grid sm:grid-cols-2 sm:gap-3">
          <Field label={t("services.durationLabel")} htmlFor="service-duration">
            <TextInput
              id="service-duration"
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
              placeholder="45"
            />
          </Field>
          <Field label={t("services.priceLabel")} htmlFor="service-price">
            <TextInput
              id="service-price"
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="45.00"
            />
          </Field>
        </div>
        {fieldErrors.durationMinutes && <Alert className="-mt-2 mb-4 py-2">{t(fieldErrors.durationMinutes)}</Alert>}
        {fieldErrors.price && <Alert className="-mt-2 mb-4 py-2">{t(fieldErrors.price)}</Alert>}
        {/* R520 */}
        <div className="-mt-1 mb-4">
          <Checkbox checked={priceFrom} onChange={setPriceFrom}>
            {t("services.priceFromLabel")}
          </Checkbox>
          <p className="ml-7.5 text-sm text-base-content/70">
            {t("services.priceFromHint", { price: price.trim() || "15" })}
          </p>
        </div>

        {/* R630 */}
        <Field label={t("services.placeLabel")} htmlFor="service-place" hint={isNew ? undefined : t("services.placeHint")}>
          <Select
            id="service-place"
            value={place}
            onChange={(next) => setPlace(next as ServicePlace)}
            options={[
              { value: "business", label: t("services.placeBusiness") },
              { value: "customer", label: t("services.placeCustomer") },
              { value: "either", label: t("services.placeEither") },
            ]}
          />
        </Field>
        {/* R630: the salon's one fee (set under Hours → booking rules), on or off per service */}
        {place !== "business" && (
          <div className="-mt-1 mb-4">
            <Checkbox checked={homeVisitFeeApplies} onChange={setHomeVisitFeeApplies}>
              {t("services.feeAppliesLabel")}
            </Checkbox>
            <p className="ml-7.5 text-sm text-base-content/70">{t("services.feeAppliesHint")}</p>
          </div>
        )}

        <GroupLabel>{t("services.performedBy")}</GroupLabel>
        {assignable.length === 0 && <p className="mb-3 text-sm text-base-content/70">{t("services.noProfessionalsCreated")}</p>}
        {assignable.length > 0 && (
          <div className="mb-1.5 rounded-field border border-base-300 px-3 py-1.5">
            {assignable.map((p) => (
              <Checkbox key={p.id} checked={professionalIds.includes(p.id)} onChange={() => toggleProfessional(p.id)}>
                {nameOf(p.name, p.nameI18n)}
                {!p.isActive && ` (${t("services.inactive")})`}
              </Checkbox>
            ))}
          </div>
        )}
        {assignable.length > 0 && professionalIds.length === 0 && (
          <p className="mt-2 mb-3 text-sm text-base-content/70">{t("services.noneAssignedHint")}</p>
        )}

        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}
