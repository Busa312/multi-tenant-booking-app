// R660: how long a deleted business account can still be restored before it
// is erased for good.
export const ACCOUNT_ERASE_AFTER_DAYS = 30;

const DAY_MS = 24 * 60 * 60_000;

/** When an account deleted at `requestedAt` is erased. */
export function eraseAt(requestedAt: Date): Date {
  return new Date(requestedAt.getTime() + ACCOUNT_ERASE_AFTER_DAYS * DAY_MS);
}

/** Accounts deleted at or before this moment are due to be erased now. */
export function erasableBefore(now: Date): Date {
  return new Date(now.getTime() - ACCOUNT_ERASE_AFTER_DAYS * DAY_MS);
}

/**
 * The owner names the account again before it goes: the subdomain, however it
 * was typed (case, spaces, or pasted with the domain after it).
 */
export function subdomainConfirmed(typed: unknown, subdomain: string): boolean {
  if (typeof typed !== "string") return false;
  const first = typed.trim().toLowerCase().split(".")[0] ?? "";
  return first.length > 0 && first === subdomain.toLowerCase();
}
