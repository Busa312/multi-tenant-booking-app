import { useState, type FormEvent } from "react";
import type { Tenant } from "@booking/shared-types";
import { SUPPORTED_CONTENT_LOCALES, enabledLocalesOf } from "@booking/shared-types";
import { cachedApi } from "../lib/cache.js";
import { useBackToSetup } from "../lib/useBackToSetup.js";
import { useLocalizedForm } from "../lib/useLocalizedForm.js";
import { useI18n } from "../i18n/I18nContext.js";
import { ContentLocaleSelect } from "./ContentLocaleSelect.js";
import { LocalizedField } from "./LocalizedField.js";
import { TranslationStatus } from "./TranslationStatus.js";
import { Alert, Button, Card, Checkbox, Eyebrow } from "./ui/index.js";

interface PublicSiteFormProps {
  tenant: Tenant;
}

/**
 * R160/R170: the booking site's languages, and its title and description in
 * each. R700: written in one language, translated into the rest — switching a
 * language on translates what's already there.
 */
export function PublicSiteForm({ tenant }: PublicSiteFormProps) {
  const { t } = useI18n();
  const copy = tenant.configJson.copy ?? {};
  const [enabledLocales, setEnabledLocales] = useState(() => enabledLocalesOf(tenant.configJson.enabledLocales));
  const [saved, setSaved] = useState(false);
  const form = useLocalizedForm({
    locales: enabledLocales,
    fields: {
      // As long as the API takes them (COPY_TITLE_MAX, COPY_DESCRIPTION_MAX)
      title: { value: copy.title ?? "", i18n: copy.titleI18n, maxLength: 70 },
      description: { value: copy.description ?? "", i18n: copy.descriptionI18n, maxLength: 200 },
    },
    autoTranslated: copy.autoTranslated,
    onChange: () => setSaved(false),
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const backToSetup = useBackToSetup();

  function toggleLocale(locale: string) {
    setSaved(false);
    if (enabledLocales.includes(locale)) {
      setEnabledLocales(enabledLocales.filter((other) => other !== locale));
      return;
    }
    const next = [...enabledLocales, locale];
    setEnabledLocales(next);
    form.translateMissing(next);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      const { text, refused } = await form.settle();
      if (refused) {
        setError(t(refused));
        return;
      }
      await cachedApi.updateTenantLocales({ enabledLocales });
      await cachedApi.updateTenantCopy({
        title: text.value.title,
        titleI18n: text.i18n.title,
        description: text.value.description,
        descriptionI18n: text.i18n.description,
        autoTranslated: text.autoTranslated,
      });
      // R420: opened from the setup guide, saving leads back to it
      if (!backToSetup()) setSaved(true);
    } catch {
      setError(t("publicSite.errSave"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card as="form" className="flex max-w-2xl flex-col gap-1 sm:p-6" onSubmit={handleSubmit} noValidate>
      <Eyebrow>{t("publicSite.languagesTitle")}</Eyebrow>
      <p className="mt-1 mb-3 text-sm text-base-content/70">{t("publicSite.languagesHint")}</p>
      <div className="mb-5 flex flex-col gap-1 border-b border-base-300 pb-5">
        {SUPPORTED_CONTENT_LOCALES.map((locale) => {
          const isDefault = locale === enabledLocales[0];
          return (
            <Checkbox
              key={locale}
              checked={enabledLocales.includes(locale)}
              // The default locale is what every plain column holds, so
              // turning it off would relabel stored text as a language it
              // isn't written in. Locked rather than silently rejected.
              disabled={isDefault}
              onChange={() => toggleLocale(locale)}
            >
              {t(`publicSite.language.${locale}`)}
              {isDefault && ` — ${t("publicSite.languageMain")}`}
            </Checkbox>
          );
        })}
      </div>

      {/* R160: one language for both fields below */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Eyebrow>{t("publicSite.textTitle")}</Eyebrow>
        <ContentLocaleSelect locales={enabledLocales} value={form.locale} onChange={form.setLocale} />
      </div>
      <TranslationStatus translation={form.translation} />

      <LocalizedField
        id="public-title"
        label={t("publicSite.titleLabel")}
        field={form.field("title")}
        placeholder={t("publicSite.titlePlaceholder")}
        hint={t("publicSite.titleHint")}
      />
      <LocalizedField
        id="public-description"
        label={t("publicSite.descriptionLabel")}
        field={form.field("description")}
        placeholder={t("publicSite.descriptionPlaceholder")}
        hint={t("publicSite.descriptionHint")}
        multiline
      />

      {error && <Alert>{error}</Alert>}
      <div className="mt-2 flex items-center gap-3">
        <Button type="submit" disabled={saving}>
          {saving ? t("common.saving") : t("common.save")}
        </Button>
        {saved && <span className="inline-flex items-center gap-1 text-sm text-success">{t("publicSite.saved")}</span>}
      </div>
    </Card>
  );
}
