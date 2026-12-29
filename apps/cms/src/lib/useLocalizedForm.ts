import { useEffect, useRef, useState } from "react";
import type { AutoTranslated, LocalizedText, TranslationKind } from "@booking/shared-types";
import { useI18n } from "../i18n/I18nContext.js";
import { cachedApi } from "./cache.js";
import {
  applyTranslations,
  draftOf,
  missingIn,
  originIn,
  planMissing,
  planOutdated,
  planTranslation,
  resultOf,
  textIn,
  tooLongIn,
  typed,
  type LocalizedDraft,
  type LocalizedSource,
  type TranslationPlan,
} from "./localizedDraft.js";

/** The longest text the API takes for a name (LOCALIZED_NAME_MAX). */
const NAME_MAX = 200;

type Job = NonNullable<TranslationPlan["job"]>;

interface FieldSetup extends Omit<LocalizedSource, "translation"> {
  /** "name" = a person: spelled in the other alphabet, not translated. */
  kind?: TranslationKind;
  /** The longest text the API takes for this field. */
  maxLength?: number;
}

/** One field as LocalizedField shows it: the text in the form's current language. */
export interface LocalizedFieldState {
  locale: string;
  text: string;
  /** The same text in the language it was written in, when that's another one. */
  original: string;
  isAuto: boolean;
  isPending: boolean;
  isMain: boolean;
  mainLocale: string;
  /** The longest text the field takes. */
  maxLength: number;
  onChange: (text: string) => void;
  onBlur: () => void;
}

/** Where the form's translations stand, for TranslationStatus. */
export interface TranslationState {
  /** Whether anything here can be translated automatically. */
  enabled: boolean;
  pending: boolean;
  failed: string[];
  /** Whether asking again could help; not for a name with letters we can't spell. */
  canRetry: boolean;
  /** Languages with a text longer than its field takes. */
  tooLong: string[];
  missing: string[];
  /** The language in view has automatic text. */
  currentIsAuto: boolean;
  /** The other languages with automatic text. */
  autoLocales: string[];
  translateMissing: () => void;
  /** Languages keeping the owner's own text although the original has changed. */
  kept: string[];
  /** Replacing those was asked for and didn't work. */
  keptFailed: boolean;
  translateKept: () => void;
  show: (locale: string) => void;
}

export interface LocalizedValues<K extends string> {
  value: Record<K, string>;
  i18n: Record<K, LocalizedText>;
  autoTranslated: AutoTranslated;
}

/** What came of `settle`: the values, or the message key saying why not to save yet. */
export type Settled<K extends string> =
  | { text: LocalizedValues<K>; refused?: undefined }
  | { text?: undefined; refused: "translation.errSave" | "translation.errTooLong" };

/** How a field's translation went: which languages have none, and whether asking again could help. */
interface Outcome {
  failed: string[];
  canRetry: boolean;
  /** Languages it came out too long for. */
  tooLong: string[];
}

const FINE: Outcome = { failed: [], canRetry: false, tooLong: [] };

interface UseLocalizedFormOptions<K extends string> {
  /** The site's languages; the first is the main one, held in the plain columns. */
  locales: string[];
  fields: Record<K, FieldSetup>;
  autoTranslated?: AutoTranslated;
  /** Called whenever a text changes, typed or translated: what was saved no longer matches. */
  onChange?: () => void;
}

/**
 * R160/R700: a form's translatable fields — one language in view for all of
 * them, and the rest filled in automatically.
 *
 * The owner writes in any one language; on leaving a field, the languages it
 * has no text in are translated and marked automatic. What they write
 * themselves is replaced only when they ask for it. `fields` seeds the form and isn't watched.
 */
export function useLocalizedForm<K extends string>({
  locales,
  fields,
  autoTranslated,
  onChange,
}: UseLocalizedFormOptions<K>) {
  const { lang } = useI18n();
  const keys = Object.keys(fields) as K[];
  const mainLocale = locales[0] ?? "";

  // Opens in the language the owner uses the CMS in, when the site has it.
  const [chosenLocale, setLocale] = useState<string>(lang);
  const locale = locales.includes(chosenLocale) ? chosenLocale : mainLocale;

  const [drafts, setDrafts] = useState(
    () =>
      Object.fromEntries(
        keys.map((key) => [
          key,
          draftOf({ value: fields[key].value, i18n: fields[key].i18n, translation: autoTranslated?.[key] }, locales),
        ]),
      ) as Record<K, LocalizedDraft>,
  );
  // The newest drafts, for answers that arrive after more typing.
  const latest = useRef(drafts);
  const jobs = useRef(new Map<K, Promise<Outcome>>());
  const [pending, setPending] = useState<K[]>([]);
  const [outcomes, setOutcomes] = useState<Partial<Record<K, Outcome>>>({});

  const [textsAvailable, setTextsAvailable] = useState(false);
  useEffect(() => {
    let live = true;
    cachedApi
      .getTranslationConfig()
      .then((config) => {
        if (live) setTextsAvailable(config.available);
      })
      // Then texts are typed by hand, as without the service.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const kindOf = (key: K): TranslationKind => fields[key].kind ?? "text";
  const maxLengthOf = (key: K): number => fields[key].maxLength ?? NAME_MAX;

  function put(key: K, draft: LocalizedDraft) {
    latest.current = { ...latest.current, [key]: draft };
    setDrafts(latest.current);
    onChange?.();
  }

  /** The answer for each language; null when asking didn't work. */
  async function ask(kind: TranslationKind, { from, text, to }: Job): Promise<LocalizedText | null> {
    try {
      return (await cachedApi.translate({ text, kind, from, to })).translations;
    } catch {
      return null;
    }
  }

  async function run(key: K, job: Job): Promise<Outcome> {
    const kind = kindOf(key);
    if (kind === "text") {
      const config = await cachedApi.getTranslationConfig().catch(() => null);
      if (config) setTextsAvailable(config.available);
      // Without the service nothing has failed, and no text is touched: the owner
      // writes each language, as before. Not knowing whether there is one is a failure.
      if (config && !config.available) return FINE;
    }
    const answer = await ask(kind, job);
    const current = latest.current[key];
    // Typed over meanwhile: that text gets a translation of its own (catchUp).
    if (textIn(current, job.from) !== job.text) return FINE;
    const applied = applyTranslations(current, job.to, answer ?? {});
    put(key, applied.draft);
    const outcome = {
      failed: applied.failed,
      canRetry: kind === "text" || answer === null,
      tooLong: tooLongIn(applied.draft, job.to, maxLengthOf(key)),
    };
    setOutcomes((previous) => ({ ...previous, [key]: outcome }));
    return outcome;
  }

  /** One job at a time per field: a second one waits, then works from the newest text. */
  function start(key: K, job: Job | null): Promise<Outcome> {
    const running = jobs.current.get(key) ?? Promise.resolve(FINE);
    if (!job) return running;
    setPending((current) => (current.includes(key) ? current : [...current, key]));
    setOutcomes((previous) => ({ ...previous, [key]: FINE }));
    const promise = running
      .then(() => run(key, job))
      .finally(() => {
        if (jobs.current.get(key) !== promise) return;
        jobs.current.delete(key);
        setPending((current) => current.filter((other) => other !== key));
      });
    jobs.current.set(key, promise);
    return promise;
  }

  /** Acts on whatever was typed in this field since the last translation. */
  function catchUp(key: K): Promise<Outcome> {
    const plan = planTranslation(latest.current[key], locales);
    if (plan.draft !== latest.current[key]) put(key, plan.draft);
    return start(key, plan.job);
  }

  /** Fills every language without text; `among` = the site's languages, when they've just changed. */
  function translateMissing(among: string[] = locales) {
    for (const key of keys) void start(key, planMissing(latest.current[key], among));
  }

  /** The owner chose to have their own outdated texts replaced. */
  function translateKept() {
    for (const key of keys) void start(key, planOutdated(latest.current[key]));
  }

  /**
   * The values to save, once running translations are in — those of text typed
   * while waiting for them too. Refused when one failed or came out too long
   * just now: the form stays open and says so, and saving again goes through.
   */
  async function settle(): Promise<Settled<K>> {
    do {
      const results = await Promise.all(keys.map(catchUp));
      if (results.some((outcome) => outcome.failed.length > 0)) return { refused: "translation.errSave" };
      if (results.some((outcome) => outcome.tooLong.length > 0)) return { refused: "translation.errTooLong" };
    } while (keys.some((key) => latest.current[key].edited !== null));

    const results = keys.map((key) => [key, resultOf(latest.current[key], locales, maxLengthOf(key))] as const);
    const autoTranslated: AutoTranslated = {};
    for (const [key, { translation }] of results) if (translation) autoTranslated[key] = translation;
    return {
      text: {
        value: Object.fromEntries(results.map(([key, result]) => [key, result.value])) as Record<K, string>,
        i18n: Object.fromEntries(results.map(([key, result]) => [key, result.i18n])) as Record<K, LocalizedText>,
        autoTranslated,
      },
    };
  }

  function field(key: K): LocalizedFieldState {
    const draft = drafts[key];
    const origin = originIn(draft, locales);
    return {
      locale,
      text: draft.texts[locale] ?? "",
      original: origin !== null && origin !== locale ? textIn(draft, origin) : "",
      isAuto: draft.auto.includes(locale),
      isPending: pending.includes(key),
      isMain: locale === mainLocale,
      mainLocale,
      maxLength: maxLengthOf(key),
      onChange: (text) => put(key, typed(latest.current[key], locale, text)),
      onBlur: () => void catchUp(key),
    };
  }

  const inOrder = (wanted: (locale: string) => boolean) => locales.filter(wanted);
  const failedIn = (key: K): string[] => outcomes[key]?.failed ?? [];
  const failed = inOrder((code) => keys.some((key) => failedIn(key).includes(code) && !textIn(drafts[key], code)));
  const tooLong = inOrder((code) => keys.some((key) => tooLongIn(drafts[key], [code], maxLengthOf(key)).length > 0));
  const translation: TranslationState = {
    enabled:
      locales.length > 1 &&
      (textsAvailable || failed.length > 0 || tooLong.length > 0 || keys.some((key) => kindOf(key) === "name")),
    pending: pending.length > 0,
    failed,
    canRetry: keys.some((key) => outcomes[key]?.canRetry && failedIn(key).length > 0),
    tooLong,
    // Not while a field is being typed in: leaving it translates it.
    missing: inOrder((code) =>
      keys.some((key) => drafts[key].edited === null && missingIn(drafts[key], locales).includes(code)),
    ),
    currentIsAuto: keys.some((key) => drafts[key].auto.includes(locale)),
    autoLocales: inOrder((code) => code !== locale && keys.some((key) => drafts[key].auto.includes(code))),
    translateMissing: () => translateMissing(),
    kept: inOrder((code) => keys.some((key) => drafts[key].edited === null && drafts[key].outdated.includes(code))),
    keptFailed: keys.some((key) => failedIn(key).some((code) => drafts[key].outdated.includes(code))),
    translateKept,
    show: setLocale,
  };

  return {
    locale,
    mainLocale,
    setLocale,
    field,
    /** The text as the owner sees it now, in the language in view (or else the original). */
    shown: (key: K): string => {
      const origin = originIn(drafts[key], locales);
      return textIn(drafts[key], locale) || (origin ? textIn(drafts[key], origin) : "");
    },
    translation,
    translateMissing,
    settle,
  };
}
