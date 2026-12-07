/**
 * A phone number as the CMS shows it, the same way whatever way it was typed:
 * a Georgian mobile as "555 14 80 04" (with or without +995 / 995 in front),
 * anything else as entered, trimmed. Display only — numbers are matched by
 * their canonical key on the server (R400), never by this.
 */
export function formatPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const local = digits.length === 12 && digits.startsWith("995") ? digits.slice(3) : digits;
  if (/^5\d{8}$/.test(local)) {
    return `${local.slice(0, 3)} ${local.slice(3, 5)} ${local.slice(5, 7)} ${local.slice(7)}`;
  }
  return raw.trim();
}

/** The number for a tel: link — digits, with a leading + kept. */
export function telHref(raw: string): string {
  const trimmed = raw.trim();
  return `tel:${trimmed.startsWith("+") ? "+" : ""}${trimmed.replace(/\D/g, "")}`;
}

/** Georgia's country code, shown fixed in front of a number the CMS asks for in Georgian form. */
export const GEORGIA_CODE = "+995";

/** The part typed after the fixed "+995": a stored number without its country code, if it has one. */
export function withoutGeorgiaCode(stored: string): string {
  return stored.trim().replace(/^(?:\+|00)?\s*995[\s-]*/, "");
}

/**
 * What's stored for the part typed after "+995": "+995 555 14 80 04", or null
 * when nothing was typed. A number typed with its own country code ("+44 …",
 * "0044 …") is another country's and is kept as typed: customers can be
 * foreign, and SMS reaches any number that carries a code.
 */
export function withGeorgiaCode(local: string): string | null {
  const typed = withoutGeorgiaCode(local);
  if (!typed) return null;
  if (/^(?:\+|00)/.test(typed)) return typed;
  return `${GEORGIA_CODE} ${formatPhone(typed)}`;
}
