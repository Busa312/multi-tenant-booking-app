import Link from "next/link";
import type { Service } from "@booking/shared-types";
import { ServiceDescription } from "./ServiceDescription";

interface ServiceCardProps {
  service: Service;
  minutesLabel: (count: number) => string;
  /** The pill's label; with the service name it is the row link's accessible name. */
  bookLabel: string;
  /** Under a description longer than two lines: show all of it, and fold it back. */
  moreLabel: string;
  lessLabel: string;
  href: (path: string) => string;
  text: (plain: string, i18n: unknown) => string;
  /** R520: the price as shown — "45 ₾" or "from 45 ₾". */
  price: string;
  /** h4 under a category's h3 (R510), h3 straight under the section's h2. */
  nameTag?: "h3" | "h4";
  /** R630: where it can take place, when that isn't only at the salon. */
  placeLabel?: string | null;
}

export function ServiceCard({ service, minutesLabel, bookLabel, moreLabel, lessLabel, href, text, price, nameTag: Name = "h3", placeLabel }: ServiceCardProps) {
  // R160: name and description resolve to the visitor's language
  const name = text(service.name, service.nameI18n);
  const description = service.description ? text(service.description, service.descriptionI18n) : null;

  return (
    // One row of an inset list. The whole row leads straight into the wizard
    // with this service already ticked: the name is the link and its
    // ::after covers the row, so "View more" can be a button of its own rather
    // than one inside a link. The pill, like an app store's "Get", says what a
    // press does. The row highlights on hover; the highlight is
    // inset (-mx-3/px-3) so it keeps clear of the tile's rounded edge.
    // On a phone the description runs under the price and pill, the row's full
    // width; from sm up they stand beside it.
    <div className="relative -mx-3 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 rounded-xl px-3 py-4 transition-colors hover:bg-base-300/50 active:bg-base-300/70 motion-reduce:transition-none">
      <Name className="col-start-1 row-start-1 font-semibold">
        <Link
          className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-primary"
          href={`${href("/book")}?serviceIds=${encodeURIComponent(service.id)}`}
          aria-label={`${bookLabel}: ${name}`}
        >
          {name}
        </Link>
      </Name>
      {description && (
        <div className="col-span-3 sm:col-span-1">
          <ServiceDescription text={description} moreLabel={moreLabel} lessLabel={lessLabel} />
        </div>
      )}
      <p className="col-span-3 mt-1 text-sm text-base-content/65 tabular-nums sm:col-span-1">
        {minutesLabel(service.durationMinutes)}
        {placeLabel && ` · ${placeLabel}`}
      </p>
      <p className="col-start-2 row-start-1 font-semibold whitespace-nowrap tabular-nums sm:row-end-4">{price}</p>
      <span className="btn btn-soft btn-primary btn-sm col-start-3 row-start-1 px-4 sm:row-end-4" aria-hidden="true">
        {bookLabel}
      </span>
    </div>
  );
}
