import type { Location, OpeningHours, PublicProfessional, Service, ServiceCategory } from "@booking/shared-types";
import { getPublicApiClient } from "./api";

export interface BookingPageData {
  services: Service[];
  // R510: the headings the services step groups under
  serviceCategories: ServiceCategory[];
  locations: Location[];
  professionals: PublicProfessional[];
  /** Weekly hours: which days are closed, and where the day picker opens. */
  openingHours: OpeningHours[];
  preselectedServiceIds: string[];
  preselectedLocationId: string | undefined;
}

/**
 * What the booking wizard needs, for the booking page and the embedded one
 * (R410) alike. A preselection from the query is kept only when it names
 * something that exists.
 */
export async function loadBookingPageData(searchParams: {
  serviceIds?: string;
  locationId?: string;
}): Promise<BookingPageData> {
  const api = getPublicApiClient();
  // R240: everyone, with the services they perform — decides which services
  // and branches can be booked at all before the customer picks anything.
  const [services, serviceCategories, locations, professionals, openingHours] = await Promise.all([
    api.listServices(),
    api.listServiceCategories(),
    api.listLocations(),
    api.listProfessionals(),
    // Only shades the day picker: without it, no day is greyed out
    api.listOpeningHours().catch((): OpeningHours[] => []),
  ]);

  const preselectedServiceIds = (searchParams.serviceIds ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => services.some((service) => service.id === id));

  const preselectedLocationId = locations.some((location) => location.id === searchParams.locationId)
    ? searchParams.locationId
    : undefined;

  return { services, serviceCategories, locations, professionals, openingHours, preselectedServiceIds, preselectedLocationId };
}
