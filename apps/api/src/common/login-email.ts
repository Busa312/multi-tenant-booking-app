/**
 * R710: the one form a CMS login's email is stored and looked up in. Every
 * place that writes or reads `tenant_user.email` goes through this, so an
 * address typed with a capital letter always finds its login.
 */
export function normalizeLoginEmail(email: unknown): string {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}
