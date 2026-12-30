import type { Lang } from "../i18n/I18nContext.js";

const BASE_DOMAIN = import.meta.env.VITE_PUBLIC_SITE_BASE_DOMAIN as string | undefined;

/**
 * This environment's marketing site: VITE_MARKETING_URL, or else the domain the
 * booking sites are under, whose root it is; the local one while developing.
 */
const MARKETING_URL =
  (import.meta.env.VITE_MARKETING_URL as string | undefined) ||
  (import.meta.env.DEV ? "http://localhost:4321" : `https://${BASE_DOMAIN || "book-it.ge"}`);

export type LegalDoc = "terms" | "dpa" | "privacy";

/** R690: the same paths as the marketing site's `legalPaths` (apps/marketing/src/lib/legal.ts). */
const PATHS: Record<LegalDoc, string> = {
  terms: "terms/",
  dpa: "legal/data-processing-agreement/",
  privacy: "privacy-policy/business/",
};

export function legalUrl(doc: LegalDoc, lang: Lang): string {
  return new URL(`${lang === "ka" ? "/" : `/${lang}/`}${PATHS[doc]}`, MARKETING_URL).href;
}
