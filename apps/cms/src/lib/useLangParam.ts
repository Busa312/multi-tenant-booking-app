import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useI18n, type Lang } from "../i18n/I18nContext.js";

const isLang = (value: string | null): value is Lang => value === "en" || value === "ka" || value === "ru";

/** Opens the page in the language of the marketing page that linked here (`?lang=`). */
export function useLangParam(): void {
  const { lang, setLang } = useI18n();
  const [searchParams] = useSearchParams();
  const requested = searchParams.get("lang");

  useEffect(() => {
    if (isLang(requested) && requested !== lang) setLang(requested);
    // Once, on arrival: afterwards the language switcher decides.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requested]);
}
