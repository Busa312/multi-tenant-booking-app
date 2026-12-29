

export type LocalizedText = Record<string, string>;

/** R700: what is known about one field's translations. */
export type FieldTranslation = {
  /** The language the owner wrote in, which the others were translated from; null when that language is gone. */
  from: string | null;
  /** The languages whose text a machine wrote and nobody has edited since. */
  auto: string[];
};

/** R700: per translatable field: {"name": {"from": "en", "auto": ["ka"]}}. A field that was never translated is absent. */
export type AutoTranslated = Record<string, FieldTranslation>;

export function localized(
  plain: string,
  i18n: unknown,
  locale: string,
  defaultLocale: string,
): string {
  if (locale === defaultLocale) {
    return plain;
  }
  if (!i18n || typeof i18n !== "object" || Array.isArray(i18n)) {
    return plain;
  }
  const value = (i18n as Record<string, unknown>)[locale];

  return typeof value === "string" && value.trim() !== "" ? value : plain;
}

/**
 * A branch's address in one language: the address line, then the city if it
 * has one. Both parts go through `pick` (a `localized` bound to a locale), so a
 * translated street never ends in a default-language city.
 */
export function localizedAddress(
  location: { addressLine: string; addressLineI18n: unknown; city: string | null; cityI18n: unknown },
  pick: (plain: string, i18n: unknown) => string,
): string {
  const line = pick(location.addressLine, location.addressLineI18n);
  return location.city ? `${line}, ${pick(location.city, location.cityI18n)}` : line;
}

export const DEFAULT_CONTENT_LOCALE = "en";

/**
 * Every locale the platform can publish in, and the default set a tenant gets
 * until an owner narrows it on the Public site text page.
 *
 * The FIRST entry of a tenant's list is its default locale — the one the plain
 * columns hold — which is why order is meaningful here and not just a set.
 */
export const SUPPORTED_CONTENT_LOCALES = ["en", "ka", "ru"] as const;
/** R570: Russian is opt-in — a site shows it only once its owner switches it on. */
export const DEFAULT_ENABLED_LOCALES: string[] = ["en", "ka"];

/** A tenant's configured locales, falling back to the platform default. */
export function enabledLocalesOf(enabledLocales: string[] | undefined): string[] {
  const valid = (enabledLocales ?? []).filter((locale) => SUPPORTED_CONTENT_LOCALES.includes(locale as never));
  return valid.length > 0 ? valid : DEFAULT_ENABLED_LOCALES;
}

export function defaultLocaleOf(enabledLocales: string[] | undefined): string {
  return enabledLocalesOf(enabledLocales)[0] ?? DEFAULT_CONTENT_LOCALE;
}

