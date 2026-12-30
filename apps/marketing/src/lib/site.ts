import { PUBLIC_CMS_URL } from "astro:env/client";
import type { Locale } from "../i18n";

/** The product's name, wherever the site says it. */
export const brandName = "Book-it";

/** A link needs its scheme: "localhost:5173" alone goes nowhere when clicked. */
function withScheme(url: string | undefined): string {
  if (!url || /^https?:\/\//i.test(url)) return url ?? "";
  return `${/^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(url) ? "http" : "https"}://${url}`;
}

/**
 * The CMS of the environment this site belongs to, so staging never sends
 * anyone to production: PUBLIC_CMS_URL, or else `cms.` on the site's own
 * domain (SITE_URL), or the local CMS while developing.
 */
export const cmsUrl =
  withScheme(PUBLIC_CMS_URL) ||
  (import.meta.env.DEV ? "http://localhost:5173" : `https://cms.${new URL(import.meta.env.SITE).hostname.replace(/^www\./, "")}`);

/** R620: the CMS's "Get the app" page, opened in this page's language. */
export const appInstallUrl = (locale: Locale): string => `${cmsUrl.replace(/\/$/, "")}/install?lang=${locale}`;

/** R730: where every "Get started" leads: registering, in this page's language. */
export const registerUrl = (locale: Locale): string => `${cmsUrl.replace(/\/$/, "")}/register?lang=${locale}`;

/** R580: the platform's inbox, offered beside the contact form and in the footer. */
export const contactEmail = "contact@book-it.ge";

/** The business in the screenshots (the seed's "salon" tenant), as it would
    be addressed on this environment's domain. */
export const demoBusiness = (site: URL | undefined) => ({
  name: "Beauty Salon",
  host: `salon.${(site?.hostname ?? "book-it.ge").replace(/^www\./, "")}`,
});
