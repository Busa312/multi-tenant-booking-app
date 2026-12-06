import type { FreePeriod } from "@booking/shared-types";
import { addMonths } from "./billing-config.js";
import { deriveStatus, type StatusFacts } from "./subscription-status.js";

const DAY = 24 * 60 * 60_000;

/** R480: the free time the platform admin can give, and how far each one reaches. */
const PERIODS: Record<FreePeriod, (from: Date) => Date> = {
  "2_weeks": (from) => new Date(from.getTime() + 14 * DAY),
  "1_month": (from) => addMonths(from, 1),
  "2_months": (from) => addMonths(from, 2),
};

export function isFreePeriod(value: unknown): value is FreePeriod {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(PERIODS, value);
}

export interface FreeTimeChange {
  trialEndsAt?: Date;
  paidThrough?: Date;
  failedAttempts?: number;
  retryAt?: null;
}

/**
 * R480: free time is added where the salon's access ends.
 *
 * - A salon on paid months (active, or in its grace period after one, its card
 *   being retried) has them pushed back: the next charge moves with them and
 *   nothing is charged for the free time. A grace period's days so far are
 *   forgiven: the free time counts from now, and the failed renewals are
 *   forgotten.
 * - Otherwise the trial runs longer, from its end or from now if it has ended.
 *   A salon that had lapsed then pays as after a trial: its old card isn't
 *   charged when the free time runs out (R470's renewals stop at the grace's end).
 */
export function freeTimeChange(facts: StatusFacts, period: FreePeriod, now: Date, graceMs: number): FreeTimeChange {
  const add = PERIODS[period];
  const { status } = deriveStatus(facts, now, graceMs);
  if (facts.paidThrough && status === "active") return { paidThrough: add(facts.paidThrough) };
  if (facts.paidThrough && status === "past_due") return { paidThrough: add(now), failedAttempts: 0, retryAt: null };
  return { trialEndsAt: add(new Date(Math.max(now.getTime(), facts.trialEndsAt.getTime()))) };
}
