import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Tenant, TenantColors } from "@booking/shared-types";
import { DEFAULT_TENANT_COLORS, isValidColor, meetsWcagAA } from "@booking/shared-types";
import { ApiError } from "@booking/api-client";
import { cachedApi } from "../lib/cache.js";
import { useBackToSetup } from "../lib/useBackToSetup.js";
import { publicSiteUrl } from "../lib/publicSiteUrl.js";
import { useI18n } from "../i18n/I18nContext.js";
import { ConfirmModal, type ConfirmRequest } from "../components/ConfirmModal.js";
import { AppShell } from "../components/AppShell.js";
import { CardSkeleton } from "../components/CardSkeleton.js";
import { ColorPresetPicker } from "../components/ColorPresetPicker.js";
import { sameColors } from "../lib/colorPresets.js";
import { Alert, Button, Card, Eyebrow, Field, Icon, Skeleton, TextInput } from "../components/ui/index.js";

type ColorField = keyof TenantColors;

const FIELDS: { key: ColorField; labelKey: string }[] = [
  { key: "primary", labelKey: "branding.fieldPrimary" },
  { key: "secondary", labelKey: "branding.fieldSecondary" },
  { key: "background", labelKey: "branding.fieldBackground" },
  { key: "text", labelKey: "branding.fieldText" },
];

// Must match apps/public-site's PreviewColorListener MESSAGE_TYPE constant.
const PREVIEW_MESSAGE_TYPE = "booking:preview-colors";

export function BrandingSettingsPage() {
  const { t } = useI18n();
  // The question waiting on an answer, if any (see ConfirmModal).
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [colors, setColors] = useState<Required<TenantColors>>(DEFAULT_TENANT_COLORS);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ColorField, string>>>({});
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [previewReady, setPreviewReady] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const backToSetup = useBackToSetup();

  useEffect(() => {
    cachedApi.getTenant().then((tn) => {
      setTenant(tn);
      setColors(savedColors(tn));
    });
  }, []);

  const previewOrigin = tenant ? publicSiteUrl(tenant.subdomain) : null;

  // Live, unsaved-edit preview (R80): postMessage draft colors into the
  // embedded public site on every change — no save/revalidation round-trip.
  // The receiving end (PreviewColorListener) validates event.origin itself.
  useEffect(() => {
    if (!previewReady || !previewOrigin) {
      return;
    }
    iframeRef.current?.contentWindow?.postMessage({ type: PREVIEW_MESSAGE_TYPE, colors }, previewOrigin);
  }, [colors, previewReady, previewOrigin]);

  function handleChange(field: ColorField, value: string) {
    setColors((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    setSavedAt(null);
  }

  // Throws away unsaved edits: back to what the site shows now.
  function handleDiscard() {
    if (!tenant) return;
    setColors(savedColors(tenant));
    setFieldErrors({});
    setSaveError(null);
  }

  // A preset replaces all four at once; still just a draft until saved.
  function handlePreset(preset: Required<TenantColors>) {
    setColors(preset);
    setFieldErrors({});
    setSavedAt(null);
  }

  function validate(): boolean {
    const errors: Partial<Record<ColorField, string>> = {};
    for (const { key, labelKey } of FIELDS) {
      if (!isValidColor(colors[key])) {
        errors[key] = t("branding.invalidColor", { label: t(labelKey) });
      }
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSavedAt(null);

    if (!validate()) {
      return;
    }

    setSaving(true);
    try {
      const updated = await cachedApi.updateTenantColors(colors);
      if (backToSetup()) return;
      setTenant(updated);
      setSavedAt(Date.now());
    } catch (err) {
      setSaveError(t(err instanceof ApiError ? "branding.errRejected" : "branding.errSave"));
    } finally {
      setSaving(false);
    }
  }

  function handleReset() {
    setConfirmRequest({
      title: t("branding.resetBtn"),
      message: t("branding.confirmReset"),
      confirmLabel: t("branding.resetBtn"),
      danger: true,
      run: () => void handleResetConfirmed(),
    });
  }

  async function handleResetConfirmed() {
    setSaveError(null);
    setResetting(true);
    try {
      const updated = await cachedApi.resetTenantColors();
      setTenant(updated);
      setColors(savedColors(updated));
      setFieldErrors({});
      setSavedAt(Date.now());
    } catch {
      setSaveError(t("branding.errReset"));
    } finally {
      setResetting(false);
    }
  }

  const contrastRatioOk = meetsWcagAA(colors.text, colors.background);
  const saved = tenant ? savedColors(tenant) : null;
  const dirty = saved !== null && !sameColors(colors, saved);
  const previewHost = previewOrigin?.replace(/^https?:\/\//, "");

  return (
    <AppShell title={t("branding.title")} subtitle={t("branding.subtitle")}>
      {!tenant && (
        // Mirrors the real two-column layout from the same constants.
        <div className={LAYOUT}>
          <CardSkeleton className={FORM} rows={6} rowHeight="52px" />
          <div className={PREVIEW}>
            <Skeleton className={`${FRAME} rounded-none`} />
          </div>
        </div>
      )}
      {tenant && (
        <div className={`${LAYOUT}`}>
          <Card as="form" onSubmit={handleSubmit} className={FORM}>
            <div className="text-[15px] font-bold">{t("branding.formTitle")}</div>
            <div className="mt-0.5 mb-5 text-sm text-base-content/70">
              {previewHost ? t("branding.formSubLive", { host: previewHost }) : t("branding.formSubStatic")}
            </div>

            <Eyebrow className="mb-2.5">{t("branding.presets")}</Eyebrow>
            <ColorPresetPicker colors={colors} onPick={handlePreset} />

            <Eyebrow className="mb-2.5">{t("branding.colors")}</Eyebrow>
            <div className="mb-2">
              {FIELDS.map(({ key, labelKey }) => (
                <Field label={t(labelKey)} key={key}>
                  <div className="flex gap-2">
                    <input
                      type="color"
                      className="h-10 w-11 flex-none cursor-pointer rounded-field border border-base-300 bg-transparent p-0.5"
                      value={isValidColor(colors[key]) && HEX_ONLY.test(colors[key]) ? colors[key] : "#000000"}
                      onChange={(e) => handleChange(key, e.target.value)}
                    />
                    <TextInput
                      type="text"
                      value={colors[key]}
                      onChange={(e) => handleChange(key, e.target.value)}
                      placeholder={DEFAULT_TENANT_COLORS[key]}
                    />
                  </div>
                  {fieldErrors[key] && <Alert flush className="mt-1 py-2">{fieldErrors[key]}</Alert>}
                </Field>
              ))}
            </div>

            {!contrastRatioOk && <Alert variant="warning">{t("branding.wcagWarning")}</Alert>}
            {saveError && <Alert>{saveError}</Alert>}
            {savedAt && <Alert variant="success">{t("branding.saved")}</Alert>}

            <Button type="submit" fullWidth disabled={saving || resetting}>
              {saving ? t("common.saving") : t("branding.saveBtn")}
            </Button>
            {/* Always there, greyed out when there's nothing to discard: no jump when it appears. */}
            <Button
              type="button"
              variant="secondary"
              icon="undo"
              fullWidth
              onClick={handleDiscard}
              disabled={!dirty || saving || resetting}
              className="mt-2.5"
            >
              {t("branding.discardBtn")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              fullWidth
              onClick={handleReset}
              disabled={saving || resetting}
              className="mt-2.5"
            >
              {resetting ? t("branding.resetting") : t("branding.resetBtn")}
            </Button>
          </Card>

          {previewOrigin ? (
            <div className={PREVIEW}>
              <div className="flex items-center gap-2 border-b border-base-300 bg-base-200/60 px-3.5 py-2.5">
                <span className="size-2.5 rounded-full bg-error/40" aria-hidden="true" />
                <span className="size-2.5 rounded-full bg-warning/50" aria-hidden="true" />
                <span className="size-2.5 rounded-full bg-success/40" aria-hidden="true" />
                <div className="ml-2.5 flex min-w-0 items-center gap-1.5 truncate rounded-full bg-base-100 px-3 py-1 text-sm text-base-content/70">
                  <Icon name="lock" size={14} />
                  {previewHost}
                </div>
              </div>
              <iframe
                ref={iframeRef}
                key={previewOrigin}
                src={previewOrigin}
                title={t("branding.previewTitle")}
                onLoad={() => setPreviewReady(true)}
                className={FRAME}
              />
            </div>
          ) : (
            <Alert flush>{t("branding.previewUnavailable")}</Alert>
          )}
        </div>
      )}
      {confirmRequest && <ConfirmModal request={confirmRequest} onClose={() => setConfirmRequest(null)} />}
    </AppShell>
  );
}

// Shared by the loaded page and its skeleton, so both reserve the same space:
// the preview frame's height in particular is what the skeleton exists to hold.
// Side by side only from `xl` — below that the sidebar leaves the preview too
// narrow, and a sticky control panel makes no sense once it's full-width.
const LAYOUT = "grid items-start gap-6 xl:grid-cols-[320px_minmax(0,1fr)]";
const FORM = "xl:sticky xl:top-24";
const PREVIEW = "overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-lg";
const FRAME = "block h-[460px] w-full border-0 xl:h-[620px]";

const HEX_ONLY = /^#([0-9a-f]{6})$/i;

/** What the booking site shows now: the saved colours over the platform defaults. */
function savedColors(tenant: Tenant): Required<TenantColors> {
  return { ...DEFAULT_TENANT_COLORS, ...tenant.configJson.colors };
}
