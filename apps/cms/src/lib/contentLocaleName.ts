import { LOCALES } from "../i18n/I18nContext.js";

/** A content language in its own words ("ქართული"), as in the CMS's language menu; an unknown code shows as itself. */
export const contentLocaleName = (code: string): string =>
  LOCALES.find((locale) => locale.code === code)?.label ?? code.toUpperCase();
