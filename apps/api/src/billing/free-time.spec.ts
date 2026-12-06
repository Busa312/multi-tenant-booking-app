import { freeTimeChange, isFreePeriod } from "./free-time.js";
import { renewalDue, type StatusFacts } from "./subscription-status.js";

const DAY = 86_400_000;
const GRACE = 7 * DAY;
const now = new Date("2026-12-04T09:00:00Z");
const at = (iso: string) => new Date(iso);
const facts = (overrides: Partial<StatusFacts>): StatusFacts => ({
  free: false,
  trialEndsAt: at("2026-12-10T09:00:00Z"),
  paidThrough: null,
  cancelAtPeriodEnd: false,
  ...overrides,
});

// R480: free time from the platform admin is added where the salon's access ends.
describe("freeTimeChange", () => {
  it("lengthens a running trial from its end", () => {
    expect(freeTimeChange(facts({}), "2_weeks", now, GRACE)).toEqual({ trialEndsAt: at("2026-12-24T09:00:00Z") });
    expect(freeTimeChange(facts({}), "2_months", now, GRACE)).toEqual({ trialEndsAt: at("2027-02-10T09:00:00Z") });
  });

  it("gives a salon whose trial ended unpaid the free time from today", () => {
    const change = freeTimeChange(facts({ trialEndsAt: at("2026-11-30T09:00:00Z") }), "1_month", now, GRACE);

    expect(change).toEqual({ trialEndsAt: at("2027-01-04T09:00:00Z") });
  });

  it("pushes a paying salon's paid months back, so its next charge moves with them", () => {
    const change = freeTimeChange(facts({ trialEndsAt: at("2026-10-01T00:00:00Z"), paidThrough: at("2027-01-31T10:00:00Z") }), "1_month", now, GRACE);

    // Calendar months, clamped like a billing month (31 Jan → 28 Feb)
    expect(change).toEqual({ paidThrough: at("2027-02-28T10:00:00Z") });
  });

  it("keeps a salon that paid during its trial on its trial, adding to the paid months after it", () => {
    const change = freeTimeChange(facts({ paidThrough: at("2027-01-10T09:00:00Z") }), "2_weeks", now, GRACE);

    expect(change).toEqual({ paidThrough: at("2027-01-24T09:00:00Z") });
  });

  it("forgives a failed renewal: the free time counts from now and the card isn't retried during it", () => {
    const before = facts({ trialEndsAt: at("2026-10-01T00:00:00Z"), paidThrough: at("2026-12-01T09:00:00Z") });
    const change = freeTimeChange(before, "2_weeks", now, GRACE);

    expect(change).toEqual({ paidThrough: at("2026-12-18T09:00:00Z"), failedAttempts: 0, retryAt: null });
    const after = { ...before, ...change, rectoken: "tok", retryAt: null };
    expect(renewalDue(after, at("2026-12-10T09:00:00Z"), GRACE)).toBe(false);
    expect(renewalDue(after, at("2026-12-18T09:00:00Z"), GRACE)).toBe(true);
  });

  it("never lets a lapsed salon's old card be charged when the free time ends", () => {
    const before = facts({ trialEndsAt: at("2026-08-01T00:00:00Z"), paidThrough: at("2026-10-01T09:00:00Z") });
    const change = freeTimeChange(before, "1_month", now, GRACE);

    expect(change).toEqual({ trialEndsAt: at("2027-01-04T09:00:00Z") });
    const after = { ...before, ...change, rectoken: "tok", retryAt: null };
    expect(renewalDue(after, at("2027-01-04T09:00:00Z"), GRACE)).toBe(false);
  });
});

describe("isFreePeriod", () => {
  it("knows only the periods offered", () => {
    expect(["2_weeks", "1_month", "2_months"].every(isFreePeriod)).toBe(true);
    expect(isFreePeriod("3_months")).toBe(false);
    expect(isFreePeriod("toString")).toBe(false);
    expect(isFreePeriod(14)).toBe(false);
  });
});
