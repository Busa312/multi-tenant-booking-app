/** The platform's legal pages (R690), each in every language. */
export const legalDocKeys = ["businessPrivacy", "customerPrivacy", "dpa", "terms", "cookies"] as const;
export type LegalDocKey = (typeof legalDocKeys)[number];

/**
 * Words in the texts that are filled in when a page is drawn, so a name, an
 * address or the product's name is written once (lib/legal.ts):
 * {brand} {operator} {idCode} {address} {email}. `[[terms]]` and the like
 * link to another legal page, named in that page's language.
 */
export interface LegalTable {
  /** Column headings; none for a two-column list of terms and their meaning. */
  head?: string[];
  rows: string[][];
}

export interface LegalSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  table?: LegalTable;
  /** Paragraphs after the bullets or the table. */
  after?: string[];
}

export interface LegalDocument {
  title: string;
  /** For search results and shared links. */
  description: string;
  intro: string[];
  sections: LegalSection[];
}

export interface LegalMessages {
  /** "Last updated: {date}". */
  updated: string;
  /** The date the texts were last changed, in this language. */
  date: string;
  /** Heading of the list of the other legal pages, under each one. */
  related: string;
  /** Above the contact form's button, after "we use these details only to reply": where the privacy policy is ([[key]] links). */
  contactPrivacy: string;
  /** The footer's heading for the legal links. */
  footerHeading: string;
  /** Each page's short name, for links. */
  labels: Record<LegalDocKey, string>;
  /** The operator's name and address as written in this language. */
  operator: { name: string; address: string };
  documents: Record<LegalDocKey, LegalDocument>;
}
