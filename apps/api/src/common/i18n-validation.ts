import { BadRequestException } from "@nestjs/common";
import type { AutoTranslated, LocalizedText } from "@booking/shared-types";
import { Prisma } from "../../generated/prisma/index.js";

// R160: validation and normalisation for the `*_i18n` JSONB columns

export const LOCALIZED_NAME_MAX = 200;

/**
 * Every locale the platform can publish in, and the set a tenant gets until an
 * owner changes it (Russian is opt-in, R570). Mirrors SUPPORTED_CONTENT_LOCALES
 * and DEFAULT_ENABLED_LOCALES in @booking/shared-types for the reason this
 * whole file is duplicated: apps/api cannot import runtime values from that package.
 */
export const SUPPORTED_CONTENT_LOCALES = ["en", "ka", "ru"];
export const DEFAULT_ENABLED_LOCALES = ["en", "ka"];
export const LOCALIZED_TEXT_MAX = 2000;

export function validateLocalizedText(
  value: unknown,
  field: string,
  enabledLocales: string[],
  maxLength: number = LOCALIZED_NAME_MAX,
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (value === null || value === undefined) {
    return Prisma.DbNull;
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new BadRequestException(`${field} must be an object keyed by locale`);
  }

  const defaultLocale = enabledLocales[0];
  const pruned: LocalizedText = {};

  for (const [locale, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry !== "string") {
      throw new BadRequestException(`${field}.${locale} must be a string`);
    }
    const trimmed = entry.trim();
    if (trimmed === "" || locale === defaultLocale) {
      continue;
    }

    if (!enabledLocales.includes(locale)) {
      throw new BadRequestException(`${field}.${locale} is not one of this tenant's enabled locales`);
    }
    if (trimmed.length > maxLength) {
      throw new BadRequestException(`${field}.${locale} must be at most ${maxLength} characters`);
    }
    pruned[locale] = trimmed;
  }

  return Object.keys(pruned).length > 0 ? pruned : Prisma.DbNull;
}

/**
 * R700: per translatable field of a row, the language it was written in and the
 * ones a machine wrote — the site's main language can be either, since an owner
 * may write in another one first. Anything that isn't one of the row's fields or the site's languages is
 * dropped. `undefined` (not sent) leaves the stored value alone.
 */
export function validateAutoTranslated(
  value: unknown,
  fields: readonly string[],
  enabledLocales: string[],
): AutoTranslated | typeof Prisma.DbNull | undefined {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.DbNull;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new BadRequestException("autoTranslated must be an object keyed by field");
  }
  const kept: AutoTranslated = {};
  for (const field of fields) {
    const sent = (value as Record<string, unknown>)[field];
    if (sent === undefined) continue;
    const { from, auto } = (sent ?? {}) as { from?: unknown; auto?: unknown };
    if (!Array.isArray(auto) || (from !== null && typeof from !== "string")) {
      throw new BadRequestException(`autoTranslated.${field} must be { from: locale | null, auto: locale[] }`);
    }
    const known = {
      from: enabledLocales.find((locale) => locale === from) ?? null,
      auto: enabledLocales.filter((locale) => auto.includes(locale)),
    };
    if (known.from !== null || known.auto.length > 0) kept[field] = known;
  }
  return Object.keys(kept).length > 0 ? kept : Prisma.DbNull;
}

export function enabledLocalesOf(configJson: unknown): string[] {
  if (!configJson || typeof configJson !== "object" || Array.isArray(configJson)) {
    return DEFAULT_ENABLED_LOCALES;
  }
  const locales = (configJson as { enabledLocales?: unknown }).enabledLocales;
  if (!Array.isArray(locales)) {
    return DEFAULT_ENABLED_LOCALES;
  }
  const valid = locales.filter(
    (locale): locale is string => typeof locale === "string" && SUPPORTED_CONTENT_LOCALES.includes(locale),
  );
  return valid.length > 0 ? valid : DEFAULT_ENABLED_LOCALES;
}
