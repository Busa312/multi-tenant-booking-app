"use client";

import { localizedAddress } from "@booking/shared-types";
import type { Location, VisitPlace } from "@booking/shared-types";
import type { Translate } from "@/i18n/locales";
import { priceText } from "@/lib/price";
import { BTN_NEXT, FOOTER, OPTION_CARD, OPTION_LIST, STEP, STEP_HEADING, STEP_HINT } from "@/lib/wizardClasses";

interface StepPlaceProps {
  /** R150: the branches to choose between; empty = the business is one card. */
  branches: Location[];
  /** R630: the business can be chosen at all (something bookable there). */
  atBusiness: boolean;
  /** R630: the customer's address can be chosen. */
  atHome: boolean;
  /** The one branch's address, under "At {salon}"; null = none. */
  salonAddress: string | null;
  /** The salon's name, as the visitor reads it. */
  salonName: string;
  /** What's chosen: "customer", "business", or a branch id; null = nothing yet. */
  selectedKey: string | null;
  /** R240: whether a branch can do every service already chosen. */
  serves: (locationId: string) => boolean;
  /** R630: the salon's fee, added once to a visit at the customer's address; "0" = none. */
  homeVisitFee: string;
  /** Whether it applies to all, some or none of the services offered there. */
  feeApplies: "all" | "some" | "none";
  onSelect: (place: VisitPlace, locationId: string | null) => void;
  onNext: () => void;
  t: Translate;
  text: (plain: string, i18n: unknown) => string;
}

// R150/R630: "Where?" — one step for the branch and the customer's address, so
// a salon with branches that also travels doesn't ask twice. First, and only
// when there's more than one answer.
export function StepPlace({
  branches,
  atBusiness,
  atHome,
  salonAddress,
  salonName,
  selectedKey,
  serves,
  homeVisitFee,
  feeApplies,
  onSelect,
  onNext,
  t,
  text,
}: StepPlaceProps) {
  const fee = Number(homeVisitFee) > 0 && feeApplies !== "none" ? priceText(t, homeVisitFee, false) : null;
  const options: { key: string; place: VisitPlace; locationId: string | null; title: string; hint: string; disabled: boolean }[] = [
    ...(!atBusiness
      ? []
      : branches.length > 0
        ? branches.map((branch) => {
            const ok = serves(branch.id);
            return {
              key: branch.id,
              place: "business" as const,
              locationId: branch.id,
              title: text(branch.name, branch.nameI18n),
              hint: ok ? localizedAddress(branch, text) : t("booking.location.unavailable"),
              disabled: !ok,
            };
          })
        : [
            {
              key: "business",
              place: "business" as const,
              locationId: null,
              title: t("booking.place.business", { salon: salonName }),
              hint: salonAddress ?? t("booking.place.businessHint"),
              disabled: false,
            },
          ]),
    ...(atHome
      ? [
          {
            key: "customer",
            place: "customer" as const,
            locationId: null,
            title: t("booking.place.customer"),
            hint: !fee
              ? t("booking.place.customerHint")
              : feeApplies === "all"
                ? t("booking.place.customerFeeHint", { fee })
                : t("booking.place.customerSomeFeeHint", { fee }),
            disabled: false,
          },
        ]
      : []),
  ];
  const heading = atHome ? t("booking.place.heading") : t("booking.location.heading");
  const chosen = options.some((option) => option.key === selectedKey && !option.disabled);

  return (
    <section className={STEP}>
      <h2 className={STEP_HEADING}>{heading}</h2>
      <p className={STEP_HINT}>{atHome ? t("booking.place.hint") : t("booking.location.hint")}</p>

      <ul className={OPTION_LIST} role="radiogroup" aria-label={heading}>
        {options.map((option) => (
          <li key={option.key}>
            <button
              type="button"
              role="radio"
              aria-checked={option.key === selectedKey}
              className={`${OPTION_CARD} disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:border-base-300`}
              disabled={option.disabled}
              onClick={() => {
                // One tap: the step's only choice, so picking moves on
                onSelect(option.place, option.locationId);
                onNext();
              }}
            >
              <span className="font-semibold">{option.title}</span>
              <span className="text-sm text-base-content/65">{option.hint}</span>
            </button>
          </li>
        ))}
      </ul>

      <div className={FOOTER}>
        <button type="button" className={BTN_NEXT} onClick={onNext} disabled={!chosen}>
          {t("common.next")}
        </button>
      </div>
    </section>
  );
}
