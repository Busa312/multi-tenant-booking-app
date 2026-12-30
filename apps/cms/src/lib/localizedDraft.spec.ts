import type { LocalizedText } from "@booking/shared-types";
import {
  applyTranslations,
  draftOf,
  planMissing,
  planOutdated,
  planTranslation,
  resultOf,
  textIn,
  tooLongIn,
  typed,
  type LocalizedDraft,
} from "./localizedDraft.js";

// R700

const SITES = [["en", "ka"], ["ka", "en"], ["en", "ru"], ["en", "ka", "ru"], ["ru", "en", "ka"]];
const ALL = ["en", "ka", "ru"];
const EMPTY = { value: "", i18n: null, translation: undefined };

/** Every language answers with the same text. */
const answer = (text: string): LocalizedText => Object.fromEntries(ALL.map((locale) => [locale, text]));

/** Leaving a field after typing in it, with the translator answering `text`. */
function leave(draft: LocalizedDraft, locales: string[], text: string): LocalizedDraft {
  const plan = planTranslation(draft, locales);
  return plan.job ? applyTranslations(plan.draft, plan.job.to, answer(text)).draft : plan.draft;
}

/** Saved, then opened again. */
function reopened(draft: LocalizedDraft, locales: string[]): LocalizedDraft {
  const { value, i18n, translation } = resultOf(draft, locales, 200);
  return draftOf({ value, i18n, translation: translation ?? undefined }, locales);
}

const cases = SITES.flatMap((locales) =>
  locales.flatMap((from) => locales.filter((fixed) => fixed !== from).map((fixed) => ({ locales, from, fixed }))),
);

describe.each(cases)("on a site in $locales, written in $from, with $fixed corrected", ({ locales, from, fixed }) => {
  const others = locales.filter((locale) => locale !== from && locale !== fixed);
  const written = leave(typed(draftOf(EMPTY, locales), from, "original"), locales, "auto");
  const corrected = leave(typed(written, fixed, "corrected"), locales, "WRONG");

  it("fills the empty languages and marks them", () => {
    expect(resultOf(written, locales, 200).translation).toEqual({ from, auto: locales.filter((locale) => locale !== from) });
  });

  it("leaves the original and the other translations alone", () => {
    expect(textIn(corrected, from)).toBe("original");
    expect(corrected.outdated).toEqual([]);
    for (const other of others) expect(textIn(corrected, other)).toBe("auto");
  });

  it.each([
    ["in the same form", corrected],
    ["after saving and reopening it", reopened(corrected, locales)],
  ])("follows a later change of the original %s", (_when, draft) => {
    const changed = leave(typed(draft, from, "original 2"), locales, "auto 2");
    expect(textIn(changed, fixed)).toBe("corrected");
    expect(changed.outdated).toEqual([fixed]);
    for (const other of others) expect(textIn(changed, other)).toBe("auto 2");
  });

  it("still knows a correction from an original after reopening", () => {
    const again = leave(typed(reopened(corrected, locales), fixed, "corrected 2"), locales, "WRONG");
    expect(textIn(again, from)).toBe("original");
    expect(again.outdated).toEqual([]);
  });
});

describe("text the owner wrote in every language", () => {
  const own = draftOf({ value: "A", i18n: { ka: "ა", ru: "А" }, translation: undefined }, ALL);

  it.each([["en", ["ka", "ru"]], ["ka", ["en", "ru"]]])("editing %s keeps the others and offers to replace them", (locale, kept) => {
    const plan = planTranslation(typed(own, locale, "new"), ALL);
    expect(plan.job).toBeNull();
    expect(plan.draft.outdated).toEqual(kept);
    expect(planOutdated(plan.draft)).toEqual({ from: locale, text: "new", to: kept });
  });

  it("is replaced only by an answer, and not once it's been typed over", () => {
    const { draft } = planTranslation(typed(own, "en", "B"), ALL);
    const failed = applyTranslations(draft, ["ka"], {});
    expect(textIn(failed.draft, "ka")).toBe("ა");
    expect(failed.failed).toEqual(["ka"]);
    expect(textIn(applyTranslations(typed(draft, "ka", "ბ"), ["ka"], { ka: "auto" }).draft, "ka")).toBe("ბ");
    expect(textIn(applyTranslations(draft, ["ka"], { ka: "auto" }).draft, "ka")).toBe("auto");
  });
});

describe("a language switched off", () => {
  // Written in Russian, which the site then dropped
  const orphaned = draftOf({ value: "Hair", i18n: { ka: "თმა" }, translation: { from: null, auto: ["en", "ka"] } }, ALL);

  it("can be filled again from any text left", () => {
    expect(planMissing(orphaned, ALL)).toEqual({ from: "en", text: "Hair", to: ["ru"] });
  });

  it("isn't saved, nor named as the original", () => {
    const written = leave(typed(draftOf(EMPTY, ALL), "ru", "Волосы"), ALL, "auto");
    expect(resultOf(written, ["en", "ka"], 200)).toEqual({
      value: "auto",
      i18n: { ka: "auto" },
      translation: { from: null, auto: ["en", "ka"] },
    });
  });

  it("hands the lead to the language edited next", () => {
    const changed = leave(typed(orphaned, "en", "Haircut"), ["en", "ka"], "auto");
    expect(textIn(changed, "ka")).toBe("auto");
  });
});

describe("a translation too long for its field", () => {
  const long = "х".repeat(75);
  const plan = planTranslation(typed(draftOf(EMPTY, ["en", "ru"]), "en", "Title"), ["en", "ru"]);
  const { draft, failed } = applyTranslations(plan.draft, ["ru"], { ru: long });

  it("is there to be shortened, and isn't called failed", () => {
    expect(failed).toEqual([]);
    expect(textIn(draft, "ru")).toBe(long);
    expect(tooLongIn(draft, ["en", "ru"], 70)).toEqual(["ru"]);
  });

  it("is left out when saved as it is, and saved once shortened", () => {
    expect(resultOf(draft, ["en", "ru"], 70)).toEqual({ value: "Title", i18n: {}, translation: { from: "en", auto: [] } });
    expect(resultOf(typed(draft, "ru", "Коротко"), ["en", "ru"], 70).i18n).toEqual({ ru: "Коротко" });
  });
});

it("clearing the original clears what was made from it", () => {
  const written = leave(typed(draftOf(EMPTY, ALL), "ka", "თმა"), ALL, "auto");
  expect(resultOf(leave(typed(written, "ka", " "), ALL, "WRONG"), ALL, 200)).toEqual({ value: "", i18n: {}, translation: null });
});
