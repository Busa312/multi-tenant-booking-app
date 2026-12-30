/**
 * R700: each language's form takes only that language's letters, so text can't
 * end up under the wrong language. Digits, punctuation and symbols are fine
 * everywhere.
 */
const FOREIGN_LETTERS: Readonly<Record<string, RegExp>> = {
  en: /(?![\p{Script=Latin}\p{Script=Common}])\p{L}/gu,
  ka: /(?![\p{Script=Georgian}\p{Script=Common}])\p{L}/gu,
  ru: /(?![\p{Script=Cyrillic}\p{Script=Common}])\p{L}/gu,
};

/** How many letters of `text` don't belong to `locale`'s alphabet. */
export function foreignLetters(text: string, locale: string): number {
  const foreign = FOREIGN_LETTERS[locale];
  return foreign ? (text.match(foreign)?.length ?? 0) : 0;
}

/**
 * Whether an edit is to be refused: it adds letters of another alphabet. Text
 * saved before this rule may already have some, and must stay editable, so an
 * edit that only removes them (or adds none) goes through.
 */
export function addsForeignLetters(before: string, after: string, locale: string): boolean {
  return foreignLetters(after, locale) > foreignLetters(before, locale);
}
