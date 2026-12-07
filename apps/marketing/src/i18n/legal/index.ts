import type { Locale } from "../types";
import { en } from "./en";
import { ka } from "./ka";
import { ru } from "./ru";
import type { LegalMessages } from "./types";

export { legalDocKeys, type LegalDocKey, type LegalMessages } from "./types";

const catalogs: Record<Locale, LegalMessages> = { ka, en, ru };

export const legalFor = (locale: Locale): LegalMessages => catalogs[locale];
