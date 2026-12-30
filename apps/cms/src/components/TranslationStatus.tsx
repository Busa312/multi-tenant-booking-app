import type { ReactNode } from "react";
import { useI18n } from "../i18n/I18nContext.js";
import { contentLocaleName } from "../lib/contentLocaleName.js";
import type { TranslationState } from "../lib/useLocalizedForm.js";
import { Icon } from "./ui/index.js";

interface TranslationStatusProps {
  translation: TranslationState;
}

const ACTION = "link font-semibold text-base-content";

/**
 * R700: one line above a form's translatable fields saying what happens to the
 * other languages: that they're filled in automatically, that it's happening,
 * which ones to look over, or that it didn't work. Always there, and as tall
 * as its longest message, so the fields under it don't move as it changes.
 */
export function TranslationStatus({ translation }: TranslationStatusProps) {
  const { t } = useI18n();
  if (!translation.enabled) return null;

  const names = (codes: string[]) => codes.map(contentLocaleName).join(", ");

  /** Languages as buttons that bring them into view. */
  const links = (codes: string[]) =>
    codes.map((code, index) => (
      <span key={code}>
        {index > 0 && " · "}
        <button type="button" className={ACTION} lang={code} onClick={() => translation.show(code)}>
          {contentLocaleName(code)}
        </button>
      </span>
    ));
  const isWarning = translation.failed.length > 0 || translation.tooLong.length > 0 || translation.keptFailed;

  let message: ReactNode;
  if (translation.pending) {
    message = t("translation.pending");
  } else if (translation.failed.length > 0) {
    message = (
      <>
        {t("translation.failed", { languages: names(translation.failed) })}{" "}
        {translation.canRetry && (
          <button type="button" className={ACTION} onClick={translation.translateMissing}>
            {t("translation.retry")}
          </button>
        )}
      </>
    );
  } else if (translation.tooLong.length > 0) {
    message = (
      <>
        {t("translation.tooLong")} {links(translation.tooLong)}
      </>
    );
  } else if (translation.missing.length > 0) {
    message = (
      <>
        {t("translation.missing", { languages: names(translation.missing) })}{" "}
        <button type="button" className={ACTION} onClick={translation.translateMissing}>
          {t("translation.translate")}
        </button>
      </>
    );
  } else if (translation.kept.length > 0) {
    message = (
      <>
        {t(translation.keptFailed ? "translation.keptFailed" : "translation.kept", {
          languages: names(translation.kept),
        })}{" "}
        <button type="button" className={ACTION} onClick={translation.translateKept}>
          {t(translation.keptFailed ? "translation.retry" : "translation.replaceKept")}
        </button>
      </>
    );
  } else if (translation.currentIsAuto) {
    message = t("translation.currentIsAuto");
  } else if (translation.autoLocales.length > 0) {
    message = (
      <>
        {t("translation.done")} {links(translation.autoLocales)}
      </>
    );
  } else {
    message = t("translation.intro");
  }

  return (
    <div className="mb-4 flex min-h-15 items-start gap-2.5 text-sm sm:min-h-10 text-base-content/70">
      {translation.pending ? (
        <span className="loading loading-spinner loading-xs mt-0.5 flex-none" aria-hidden="true" />
      ) : (
        <Icon name={isWarning ? "warning" : "translate"} size={18} className="flex-none" />
      )}
      <p role="status">{message}</p>
    </div>
  );
}
