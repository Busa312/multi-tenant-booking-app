/** R700: the language a text is written in, told by its letters; `fallback` when they don't tell. */
export function languageOf(text: string, fallback: string): string {
  const count = (pattern: RegExp): number => text.match(pattern)?.length ?? 0;
  const georgian = count(/\p{Script=Georgian}/gu);
  const cyrillic = count(/\p{Script=Cyrillic}/gu);
  const latin = count(/\p{Script=Latin}/gu);
  const most = Math.max(georgian, cyrillic, latin);
  if (most === 0) return fallback;
  if (georgian === most) return "ka";
  return cyrillic === most ? "ru" : "en";
}
