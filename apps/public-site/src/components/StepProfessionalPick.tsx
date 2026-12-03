"use client";

import type { PublicProfessional, Service } from "@booking/shared-types";
import type { Translate } from "@/i18n/locales";
import { BTN_BACK, BTN_NEXT, FOOTER, FOOTER_BUTTONS, FOOTER_STACK, OPTION_CARD, OPTION_LIST, STATUS_TEXT, STEP, STEP_HEADING, STEP_HINT } from "@/lib/wizardClasses";
import { SelectionTotal } from "./SelectionTotal";

// The same height as StepProfessional's cards: "Any available" carries a hint
// line and the people don't, so a name-only card centres its line in it.
const PROFESSIONAL_CARD = `${OPTION_CARD} min-h-19 justify-center`;

interface StepProfessionalPickProps {
  /** The people to choose from; null while they're being worked out. */
  people: PublicProfessional[] | null;
  /** The person chosen; null = any available (when offered); undefined = nothing chosen yet. */
  selectedId: string | null | undefined;
  /** "Any available" is offered (by time); starting with a person, it isn't. */
  allowAny: boolean;
  /** A line under the heading, already translated. */
  hint?: string;
  /** Shown instead of the list when there's nobody to choose. */
  empty: string;
  /** The services chosen so far, for the running total (none yet when the person comes first). */
  services?: Service[];
  onSelect: (professionalId: string | null) => void;
  onNext: () => void;
  onBack?: () => void;
  t: Translate;
  text: (plain: string, i18n: unknown) => string;
}

/**
 * R640: one person for the whole visit — the one a customer starts with
 * (by professional), or, after picking a time first, whoever is free then.
 */
export function StepProfessionalPick({
  people,
  selectedId,
  allowAny,
  hint,
  empty,
  services = [],
  onSelect,
  onNext,
  onBack,
  t,
  text,
}: StepProfessionalPickProps) {
  const chosen = selectedId === null ? allowAny : selectedId !== undefined && !!people?.some((p) => p.id === selectedId);

  return (
    <section className={STEP}>
      <h2 className={STEP_HEADING}>{t("booking.professional.heading")}</h2>
      {hint && <p className={STEP_HINT}>{hint}</p>}

      {people === null ? (
        <p className={STATUS_TEXT}>
          <span className="loading loading-spinner loading-sm" aria-hidden="true" />
          {t("common.loading")}
        </p>
      ) : (
        <ul className={OPTION_LIST} role="radiogroup" aria-label={t("booking.professional.heading")}>
          {allowAny && (
            <li>
              <button
                type="button"
                role="radio"
                aria-checked={selectedId === null}
                className={PROFESSIONAL_CARD}
                onClick={() => {
                  // One tap: picking is the step's only choice, so it moves on
                  onSelect(null);
                  onNext();
                }}
              >
                <span className="font-semibold">{t("booking.professional.any")}</span>
                <span className="text-sm text-base-content/65">{t("booking.professional.anyHint")}</span>
              </button>
            </li>
          )}
          {people.map((professional) => (
            <li key={professional.id}>
              <button
                type="button"
                role="radio"
                aria-checked={selectedId === professional.id}
                className={PROFESSIONAL_CARD}
                onClick={() => {
                  onSelect(professional.id);
                  onNext();
                }}
              >
                <span className="font-semibold">{text(professional.name, professional.nameI18n)}</span>
              </button>
            </li>
          ))}
          {people.length === 0 && !allowAny && <li className={STATUS_TEXT}>{empty}</li>}
        </ul>
      )}

      <div className={FOOTER}>
        <div className={FOOTER_STACK}>
          <SelectionTotal services={services} t={t} />
          <div className={FOOTER_BUTTONS}>
            {onBack && (
              <button type="button" className={BTN_BACK} onClick={onBack}>
                {t("common.back")}
              </button>
            )}
            <button type="button" className={BTN_NEXT} onClick={onNext} disabled={!chosen}>
              {t("common.next")}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
