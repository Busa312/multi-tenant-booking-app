import { localeHome, type Locale } from "../i18n";
import { legalFor } from "../i18n/legal";
import type { LegalDocKey } from "../i18n/legal/types";
import { brandName, contactEmail } from "./site";

/** The operator's identification code (Revenue Service / NAPR register): the same in every language. */
export const operatorIdCode = "01017049611";

/** R690: where each legal page lives, under each language's home. */
export const legalPaths: Record<LegalDocKey, string> = {
  businessPrivacy: "privacy-policy/business/",
  customerPrivacy: "privacy-policy/customers/",
  dpa: "legal/data-processing-agreement/",
  terms: "terms/",
  cookies: "cookies/",
};

export const legalPath = (locale: Locale, key: LegalDocKey): string => `${localeHome(locale)}${legalPaths[key]}`;

/** Fills the words written once ({brand}, {operator}, …) into a text. {email} is left for the page to link. */
export function fillLegal(text: string, locale: Locale): string {
  const { operator } = legalFor(locale);
  return text
    .replaceAll("{brand}", brandName)
    .replaceAll("{operator}", operator.name)
    .replaceAll("{idCode}", operatorIdCode)
    .replaceAll("{address}", operator.address);
}

export { contactEmail };
