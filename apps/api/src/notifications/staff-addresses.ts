/**
 * Who on the platform's side hears about a contact request (R580), a new
 * business or one that texts a lot (R730): `CONTACT_NOTIFY_EMAIL`, one address
 * or several separated by commas (say, contact@book-it.ge and a person's own
 * inbox). Blanks, repeats and anything that isn't an address are dropped.
 */
export function notifyAddresses(value: string | undefined): string[] {
  const addresses = (value ?? "")
    .split(/[,;\s]+/)
    .map((address) => address.trim())
    .filter((address) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address));
  return [...new Set(addresses.map((address) => address.toLowerCase()))];
}

/**
 * The admin page's address, for an email's button; null when the API doesn't
 * know its own, or was given one that isn't an address ("api.book-it.ge"
 * without https://): an email without the button beats no email.
 */
export function adminPageUrl(apiPublicUrl: string | undefined): string | null {
  const apiUrl = apiPublicUrl?.trim() ?? "";
  return /^https?:\/\//i.test(apiUrl) && URL.canParse("/admin", apiUrl) ? new URL("/admin", apiUrl).href : null;
}
