import { useState, type FormEvent } from "react";
import type { ServiceCategory } from "@booking/shared-types";
import { cachedApi } from "../lib/cache.js";
import { useI18n } from "../i18n/I18nContext.js";
import { useLocalizedForm } from "../lib/useLocalizedForm.js";
import { contentLocaleName } from "../lib/contentLocaleName.js";
import { Modal } from "./Modal.js";
import { LocalizedField } from "./LocalizedField.js";
import { TranslationStatus } from "./TranslationStatus.js";
import { ContentLocaleSelect } from "./ContentLocaleSelect.js";
import { Alert, Button } from "./ui/index.js";

interface EditCategoryModalProps {
  target: ServiceCategory | "new";
  locales: string[];
  onClose: () => void;
  onSaved: (saved: ServiceCategory) => void;
}

/** R510: naming a service category, in every language the site shows (R160). */
export function EditCategoryModal({ target, locales, onClose, onSaved }: EditCategoryModalProps) {
  const { t } = useI18n();
  const isNew = target === "new";
  const form = useLocalizedForm({
    locales,
    fields: { name: { value: isNew ? "" : target.name, i18n: isNew ? null : target.nameI18n } },
    autoTranslated: isNew ? undefined : target.autoTranslated,
  });
  const [nameMissing, setNameMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      const payload = { name: text.value.name, nameI18n: text.i18n.name, autoTranslated: text.autoTranslated };
      onSaved(isNew ? await cachedApi.createServiceCategory(payload) : await cachedApi.updateServiceCategory(target.id, payload));
    } catch {
      setError(t("services.errCategorySave"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={isNew ? t("services.categoryNew") : t("services.categoryEdit")}
      onClose={onClose}
      headerAction={<ContentLocaleSelect locales={locales} value={form.locale} onChange={form.setLocale} />}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="category-form" disabled={saving}>
            {saving ? t("common.saving") : isNew ? t("common.create") : t("common.save")}
          </Button>
        </>
      }
    >
      <form id="category-form" onSubmit={handleSubmit} noValidate>
        <TranslationStatus translation={form.translation} />
        <LocalizedField
          id="category-name"
          label={t("services.categoryNameLabel")}
          field={form.field("name")}
          placeholder={t("services.categoryNamePlaceholder")}
        />
        {nameMissing && (
          <Alert className="-mt-2 mb-4 py-2">
            {t(form.shown("name") ? "translation.errMain" : "services.errNameRequired", {
              language: contentLocaleName(form.mainLocale),
            })}
          </Alert>
        )}
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}
