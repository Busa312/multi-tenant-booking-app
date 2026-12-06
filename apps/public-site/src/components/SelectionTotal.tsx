import type { Service } from "@booking/shared-types";
import type { Translate } from "@/i18n/locales";
import { priceText } from "@/lib/price";

interface SelectionTotalProps {
  /** The services chosen so far. */
  services: Service[];
  t: Translate;
}

/**
 * "Total: about 45 min · 40.00 ₾" — what's been chosen so far, on its own line
 * above a step's buttons (so the buttons never wrap around it), and the same on
 * every step after the services are picked. Nothing until something is.
 */
export function SelectionTotal({ services, t }: SelectionTotalProps) {
  if (services.length === 0) return null;
  const minutes = services.reduce((sum, service) => sum + service.durationMinutes, 0);
  const price = services.reduce((sum, service) => sum + Number(service.price), 0);
  return (
    <p className="text-sm font-semibold tabular-nums" aria-live="polite">
      {t("booking.services.totalLine", {
        minutes,
        // R520: "from" if any of them is a starting price
        price: priceText(t, price.toFixed(2), services.some((service) => service.priceFrom)),
      })}
    </p>
  );
}
