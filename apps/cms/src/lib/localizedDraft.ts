import type { FieldTranslation, LocalizedText } from "@booking/shared-types";

// R700: what one translatable field holds while its form is open, and what
// happens to it — kept apart from React (useLocalizedForm drives it).

export interface LocalizedDraft {
  /** The text in each language, the site's main one included. */
  texts: LocalizedText;
  /** Languages whose text a machine wrote and the owner hasn't touched. */
  auto: string[];
  /** The language the automatic texts are translated from. */
  origin: string | null;
  /** The language typed in since the last translation. */
  edited: string | null;
  /** Languages whose own text was written for an earlier version of the original. */
  outdated: string[];
  /**
   * Whether other languages were translated from `origin`, corrected since or
   * not. Until then no text is known to come from another.
   */
  derived: boolean;
}

export interface LocalizedSource {
  /** The plain column: the main language's text. */
  value: string;
  i18n: LocalizedText | null | undefined;
  /** What was saved about its translations; nothing for text that never had any. */
  translation: FieldTranslation | undefined;
}

export const textIn = (draft: LocalizedDraft, locale: string): string => draft.texts[locale]?.trim() ?? "";

const ownTextIn = (draft: Pick<LocalizedDraft, "texts" | "auto">, locales: readonly string[]): string | null =>
  locales.find((locale) => draft.texts[locale]?.trim() && !draft.auto.includes(locale)) ?? null;

/** The original, as long as it has text and the site still has its language. */
export const originIn = (draft: LocalizedDraft, locales: readonly string[]): string | null =>
  draft.origin !== null && locales.includes(draft.origin) && textIn(draft, draft.origin) ? draft.origin : null;

export function draftOf(source: LocalizedSource, locales: readonly string[]): LocalizedDraft {
  const texts = { ...(source.i18n ?? {}), [locales[0] ?? ""]: source.value };
  const { from = null, auto = [] } = source.translation ?? {};
  const draft = { texts, auto, origin: from, edited: null, outdated: [], derived: from !== null || auto.length > 0 };
  return { ...draft, origin: originIn(draft, locales) ?? ownTextIn(draft, locales) };
}

/** The owner types: that language's text is theirs from here on. */
export function typed(draft: LocalizedDraft, locale: string, text: string): LocalizedDraft {
  return {
    ...draft,
    texts: { ...draft.texts, [locale]: text },
    auto: draft.auto.filter((other) => other !== locale),
    outdated: draft.outdated.filter((other) => other !== locale),
    edited: locale,
  };
}

export interface TranslationPlan {
  draft: LocalizedDraft;
  /** Null when there is nothing to translate. */
  job: { from: string; text: string; to: string[] } | null;
}

/**
 * What the last edit calls for. Empty languages are filled in; automatic ones
 * follow their original when it changes. Text the owner wrote is never touched
 * (only noted as outdated, for planOutdated), and correcting one translation
 * doesn't redo the others.
 */
export function planTranslation(draft: LocalizedDraft, locales: readonly string[]): TranslationPlan {
  const from = draft.edited;
  if (from === null) return { draft, job: null };
  const text = textIn(draft, from);
  const settled = { ...draft, edited: null };

  if (!text) {
    // The original was removed: its translations go with it.
    if (from !== draft.origin) return { draft: settled, job: null };
    const texts = { ...draft.texts };
    for (const locale of draft.auto) delete texts[locale];
    return {
      draft: { ...settled, texts, auto: [], origin: ownTextIn({ texts, auto: [] }, locales), outdated: [], derived: false },
      job: null,
    };
  }

  // Correcting a translation doesn't make it the original. With none made, the one being worked on leads.
  const origin = (draft.derived ? originIn(draft, locales) : null) ?? from;
  const to = locales.filter(
    (locale) => locale !== from && (!textIn(draft, locale) || (from === origin && draft.auto.includes(locale))),
  );
  const outdated =
    from === origin
      ? locales.filter((locale) => locale !== from && textIn(draft, locale) && !draft.auto.includes(locale))
      : draft.outdated;
  return { draft: { ...settled, origin, outdated }, job: to.length > 0 ? { from, text, to } : null };
}

/**
 * Fills the languages that have no text from the original — asked for by the
 * owner. With the original's language gone from the site, any text will do.
 */
export function planMissing(draft: LocalizedDraft, locales: readonly string[]): TranslationPlan["job"] {
  const from = originIn(draft, locales) ?? locales.find((locale) => textIn(draft, locale)) ?? null;
  if (from === null) return null;
  const to = locales.filter((locale) => locale !== from && !textIn(draft, locale));
  return to.length > 0 ? { from, text: textIn(draft, from), to } : null;
}

/** Replaces the owner's outdated texts with translations — only ever asked for by the owner. */
export function planOutdated(draft: LocalizedDraft): TranslationPlan["job"] {
  const from = draft.origin;
  if (from === null || draft.outdated.length === 0) return null;
  return { from, text: textIn(draft, from), to: draft.outdated };
}

/**
 * Puts an answer in. A language written by hand meanwhile keeps its text; one
 * that couldn't be translated loses its old automatic text, which no longer
 * matches the original. The owner's own outdated text goes only once there is a
 * translation to replace it. One longer than the field takes is put in all the
 * same, for the owner to shorten (see tooLongIn).
 */
export function applyTranslations(
  draft: LocalizedDraft,
  to: readonly string[],
  translations: LocalizedText,
): { draft: LocalizedDraft; failed: string[] } {
  const texts = { ...draft.texts };
  const auto = new Set(draft.auto);
  const outdated = new Set(draft.outdated);
  const failed: string[] = [];
  for (const locale of to) {
    const own = textIn(draft, locale) !== "" && !auto.has(locale);
    if (own && !outdated.has(locale)) continue;
    const translated = translations[locale]?.trim();
    if (translated) {
      texts[locale] = translated;
      auto.add(locale);
      outdated.delete(locale);
    } else {
      if (!own) {
        delete texts[locale];
        auto.delete(locale);
      }
      failed.push(locale);
    }
  }
  const derived = draft.derived || auto.size > 0;
  return { draft: { ...draft, texts, auto: [...auto], outdated: [...outdated], derived }, failed };
}

/** Languages without text although another language has some. */
export const missingIn = (draft: LocalizedDraft, locales: readonly string[]): string[] =>
  locales.some((locale) => textIn(draft, locale)) ? locales.filter((locale) => !textIn(draft, locale)) : [];

/** Languages whose text is longer than the field takes. */
export const tooLongIn = (draft: LocalizedDraft, locales: readonly string[], maxLength: number): string[] =>
  locales.filter((locale) => textIn(draft, locale).length > maxLength);

export interface LocalizedResult {
  value: string;
  i18n: LocalizedText;
  /** Null when there is nothing to know: no text was translated from another. */
  translation: FieldTranslation | null;
}

/**
 * What to save: trimmed, and only the languages the site publishes in. An
 * automatic text that is still too long is left out (visitors then see the main
 * language); the owner's own is theirs to shorten, and the API refuses it.
 */
export function resultOf(typedDraft: LocalizedDraft, locales: readonly string[], maxLength: number): LocalizedResult {
  const texts = { ...typedDraft.texts };
  for (const locale of tooLongIn(typedDraft, locales, maxLength)) {
    if (typedDraft.auto.includes(locale)) delete texts[locale];
  }
  const draft = { ...typedDraft, texts };
  const [main = "", ...others] = locales;
  const from = draft.derived ? originIn(draft, locales) : null;
  const auto = locales.filter((locale) => draft.auto.includes(locale) && textIn(draft, locale));
  return {
    value: textIn(draft, main),
    i18n: Object.fromEntries(others.map((locale) => [locale, textIn(draft, locale)]).filter(([, text]) => text)),
    translation: from !== null || auto.length > 0 ? { from, auto } : null,
  };
}
