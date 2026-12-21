import type { AdminTenantSummary, SubscriptionStatus } from "@booking/shared-types";

/** R430: what the admin's salon list is narrowed to. An empty string means "any". */
export interface TenantFilter {
  /** Words typed in the search box; each must be in the salon's name or subdomain. */
  search: string;
  state: SubscriptionStatus | "deleted" | "";
  setup: AdminTenantSummary["setup"] | "";
  planId: string;
}

/** R660: a deleted salon is only ever "deleted", whatever its subscription was. */
export function tenantState(tenant: AdminTenantSummary): SubscriptionStatus | "deleted" {
  return tenant.deletion ? "deleted" : tenant.subscription.status;
}

export function matchesTenantFilter(tenant: AdminTenantSummary, filter: TenantFilter): boolean {
  if (filter.state && tenantState(tenant) !== filter.state) return false;
  if (filter.setup && tenant.setup !== filter.setup) return false;
  if (filter.planId) {
    // A salon on trial or free use has a plan on record it never chose: it isn't "on" that plan.
    const { free, paidThrough, planId } = tenant.subscription;
    if (free || !paidThrough || planId !== filter.planId) return false;
  }
  const text = (tenant.name + " " + tenant.subdomain).toLowerCase();
  return filter.search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/**
 * The two functions above as source, for the admin page's script: the list is
 * already in the browser, so it is filtered there, by the rule tested here.
 * They may use only their arguments and each other.
 */
export const tenantFilterScript = [tenantState, matchesTenantFilter].map(String).join("\n");
