import type { AdminTenantSummary } from "@booking/shared-types";
import { matchesTenantFilter, tenantFilterScript, tenantState, type TenantFilter } from "./tenant-filter.js";

const ANY: TenantFilter = { search: "", state: "", setup: "", planId: "" };

const salon = (
  over: Partial<Omit<AdminTenantSummary, "subscription">> = {},
  subscription: Partial<AdminTenantSummary["subscription"]> = {},
): AdminTenantSummary => ({
  id: "t1",
  name: "Studio Nino",
  subdomain: "nino-vake",
  timezone: "Asia/Tbilisi",
  createdAt: "2026-12-01T00:00:00.000Z",
  setup: "finished",
  deletion: null,
  selfRegistration: null,
  ...over,
  subscription: {
    status: "active",
    planId: "early",
    accessUntil: "2027-01-01T00:00:00.000Z",
    paidThrough: "2027-01-01T00:00:00.000Z",
    free: false,
    cancelAtPeriodEnd: false,
    smsThisMonth: 0,
    ...subscription,
  },
});
const deletion = { requestedAt: "2026-12-01T00:00:00.000Z", requestedBy: "owner" as const, eraseAt: "2026-12-31T00:00:00.000Z" };

// R430
describe("finding a salon on the admin page", () => {
  it("shows every salon, deleted ones included, when nothing is asked for", () => {
    expect(matchesTenantFilter(salon(), ANY)).toBe(true);
    expect(matchesTenantFilter(salon({ deletion }), ANY)).toBe(true);
    expect(matchesTenantFilter(salon(), { ...ANY, search: "   " })).toBe(true);
  });

  it.each(["nino", "STUDIO", "vake", " nino  studio ", "studio vake"])("finds it by its name or subdomain: %p", (search) => {
    expect(matchesTenantFilter(salon(), { ...ANY, search })).toBe(true);
  });

  it("needs every word to match", () => {
    expect(matchesTenantFilter(salon(), { ...ANY, search: "studio lilia" })).toBe(false);
  });

  it("searches Georgian and Russian names, and takes punctuation literally", () => {
    expect(matchesTenantFilter(salon({ name: "სალონი ლილია" }), { ...ANY, search: "ლილია" })).toBe(true);
    expect(matchesTenantFilter(salon({ name: "Салон Лилия" }), { ...ANY, search: "лилия" })).toBe(true);
    expect(matchesTenantFilter(salon(), { ...ANY, search: ".*" })).toBe(false);
  });

  it("combines the filters", () => {
    const filter: TenantFilter = { search: "nino", state: "active", setup: "finished", planId: "early" };
    expect(matchesTenantFilter(salon(), filter)).toBe(true);
    expect(matchesTenantFilter(salon({ setup: "in_progress" }), filter)).toBe(false);
    expect(matchesTenantFilter(salon({}, { status: "past_due" }), filter)).toBe(false);
    expect(matchesTenantFilter(salon({}, { planId: "pro" }), filter)).toBe(false);
  });

  // R660
  it("lists a deleted salon as deleted, never under the subscription it had", () => {
    expect(tenantState(salon({ deletion }))).toBe("deleted");
    expect(matchesTenantFilter(salon({ deletion }), { ...ANY, state: "active" })).toBe(false);
    expect(matchesTenantFilter(salon({ deletion }), { ...ANY, state: "deleted" })).toBe(true);
  });

  // R480
  it("counts a salon as on a plan only once it has paid for it", () => {
    const filter = { ...ANY, planId: "early" };
    expect(matchesTenantFilter(salon({}, { status: "trial", paidThrough: null }), filter)).toBe(false);
    expect(matchesTenantFilter(salon({}, { status: "free", free: true }), filter)).toBe(false);
  });

  it("works the same as the source the page is given", () => {
    const inPage = new Function(`"use strict"; ${tenantFilterScript}; return matchesTenantFilter;`)() as typeof matchesTenantFilter;
    expect(inPage(salon(), { ...ANY, search: "nino", state: "active" })).toBe(true);
    expect(inPage(salon({ deletion }), { ...ANY, state: "active" })).toBe(false);
  });
});
