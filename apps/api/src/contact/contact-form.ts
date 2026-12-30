/**
 * R580: the marketing site's contact form, checked. Pure: no I/O. The form
 * already marks its fields required and caps their lengths, so anything that
 * fails here came from a stale page or a script — it isn't worth a field-by-
 * field message, only "couldn't send".
 */

export type ContactLocale = "ka" | "en" | "ru";

export interface ContactFormData {
  name: string;
  /** null = not given; so with the phone. */
  business: string | null;
  phone: string | null;
  email: string;
  message: string | null;
  locale: ContactLocale;
  /** R690: only an older copy of the page sends it: there, sending the form accepted these terms. Now null. */
  termsVersion: string | null;
}

export type ParsedContactForm =
  | { kind: "valid"; data: ContactFormData }
  /** The honeypot was filled: a bot. Answered like a success, and dropped. */
  | { kind: "spam"; locale: ContactLocale }
  | { kind: "invalid"; locale: ContactLocale };

const LIMITS = { name: 100, business: 150, phone: 40, email: 200, message: 2000 } as const;
/** Loose on purpose: a person reads it, nothing is texted to it. Also R730's optional phone. */
export const CONTACT_PHONE = /^\+?[0-9 ()-]{6,40}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** R690: a publication date, YYYY-MM-DD. */
export const TERMS_VERSION = /^\d{4}-\d{2}-\d{2}$/;

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

export function localeOf(value: unknown): ContactLocale {
  return value === "en" || value === "ru" ? value : "ka";
}

export function parseContactForm(body: unknown): ParsedContactForm {
  const fields = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const locale = localeOf(fields.locale);
  if (text(fields.website) !== "") return { kind: "spam", locale };

  const name = text(fields.name);
  const business = text(fields.business);
  const phone = text(fields.phone);
  const email = text(fields.email);
  const message = text(fields.message);
  const fits =
    name.length >= 1 && name.length <= LIMITS.name &&
    business.length <= LIMITS.business &&
    (phone === "" || CONTACT_PHONE.test(phone)) &&
    email.length <= LIMITS.email && EMAIL.test(email) &&
    message.length <= LIMITS.message;
  if (!fits) return { kind: "invalid", locale };

  // The page no longer asks to accept the terms (R730 does); an older, cached copy still does.
  const terms = text(fields.termsVersion);
  const termsVersion = TERMS_VERSION.test(terms) ? terms : null;
  return { kind: "valid", data: { name, business: business || null, phone: phone || null, email, message: message || null, locale, termsVersion } };
}

/** Where the visitor goes next: the marketing site's thank-you or try-again page, in their language. */
export function resultUrl(marketingUrl: string, locale: ContactLocale, result: "thanks" | "sorry"): string {
  const prefix = locale === "ka" ? "" : `/${locale}`;
  return new URL(`${prefix}/contact/${result}/`, marketingUrl).href;
}
