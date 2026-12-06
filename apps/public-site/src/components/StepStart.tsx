"use client";

import type { Translate } from "@/i18n/locales";
import type { BookingMode } from "@/lib/visit-booking";
import { BTN_BACK, BTN_NEXT, FOOTER, OPTION_CARD, OPTION_LIST, STEP, STEP_HEADING, STEP_HINT } from "@/lib/wizardClasses";

interface StepStartProps {
  /** The ways offered here, in order (R640: by service is always one). */
  modes: BookingMode[];
  selected: BookingMode | null;
  onSelect: (mode: BookingMode) => void;
  onNext: () => void;
  /** Back to "Where?", when it came first (R630). */
  onBack?: () => void;
  t: Translate;
}

// R640: what the customer would rather choose first — what's done, who does
// it, or when. The steps that follow are reordered to match.
export function StepStart({ modes, selected, onSelect, onNext, onBack, t }: StepStartProps) {
  return (
    <section className={STEP}>
      <h2 className={STEP_HEADING}>{t("booking.start.heading")}</h2>
      <p className={STEP_HINT}>{t("booking.start.hint")}</p>

      <ul className={OPTION_LIST} role="radiogroup" aria-label={t("booking.start.heading")}>
        {modes.map((mode) => (
          <li key={mode}>
            <button
              type="button"
              role="radio"
              aria-checked={mode === selected}
              className={OPTION_CARD}
              onClick={() => {
                // One tap: the step's only choice, so picking moves on
                onSelect(mode);
                onNext();
              }}
            >
              <span className="font-semibold">{t(`booking.start.${mode}`)}</span>
              <span className="text-sm text-base-content/65">{t(`booking.start.${mode}Hint`)}</span>
            </button>
          </li>
        ))}
      </ul>

      <div className={FOOTER}>
        {onBack && (
          <button type="button" className={BTN_BACK} onClick={onBack}>
            {t("common.back")}
          </button>
        )}
        <button type="button" className={BTN_NEXT} onClick={onNext} disabled={selected === null}>
          {t("common.next")}
        </button>
      </div>
    </section>
  );
}
