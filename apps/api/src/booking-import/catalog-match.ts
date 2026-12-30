import type { ImportProblem } from "@booking/shared-types";

/** Something the salon named: a service, a professional or a branch, with its translations (R160). */
export interface NamedItem {
  id: string;
  name: string;
  nameI18n: unknown;
}

export type MatchResult<T> = { item: T } | { problem: ImportProblem };

const normalize = (text: string) => text.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/** Every name an item goes by: its default-language name and each translation. */
function namesOf(item: NamedItem): string[] {
  const translations =
    item.nameI18n && typeof item.nameI18n === "object"
      ? Object.values(item.nameI18n as Record<string, unknown>).filter((value): value is string => typeof value === "string")
      : [];
  return [item.name, ...translations].map(normalize).filter((name) => name !== "");
}

/**
 * R650: finds what a spreadsheet cell names, in any of the salon's languages,
 * ignoring case and spacing. A name two items share is refused rather than
 * guessed, and so is one nothing has.
 */
export function nameMatcher<T extends NamedItem>(items: readonly T[], what: "service" | "professional" | "branch"): (text: string) => MatchResult<T> {
  const byName = new Map<string, Set<T>>();
  for (const item of items) {
    for (const name of namesOf(item)) {
      const holders = byName.get(name) ?? new Set<T>();
      holders.add(item);
      byName.set(name, holders);
    }
  }
  return (text) => {
    const holders = [...(byName.get(normalize(text)) ?? [])];
    if (holders.length === 1 && holders[0]) return { item: holders[0] };
    if (holders.length > 1) return { problem: { code: `ambiguous_${what}`, values: { name: text } } };
    return { problem: { code: `unknown_${what}`, values: { name: text } } };
  };
}
