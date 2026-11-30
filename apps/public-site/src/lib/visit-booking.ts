import { offeredAt } from "@booking/shared-types";
import type { PublicProfessional, ServicePlace, VisitPlace, VisitSlot } from "@booking/shared-types";

/**
 * R200/R240 eligibility rules for the booking flow, in one place so every step
 * agrees. The API re-checks all of it; these only decide what to offer.
 */

// R180: null = works at every branch
export const worksAt = (professional: PublicProfessional, locationId: string | null): boolean =>
  locationId === null || professional.locationId === null || professional.locationId === locationId;

export const performs = (professional: PublicProfessional, serviceId: string): boolean =>
  professional.serviceIds.includes(serviceId);

export const qualifiedFor = (
  professionals: readonly PublicProfessional[],
  serviceId: string,
  locationId: string | null,
): PublicProfessional[] =>
  professionals.filter((professional) => worksAt(professional, locationId) && performs(professional, serviceId));

/** People who can do every one of these services — one person for the whole visit. */
export const allRounders = (
  professionals: readonly PublicProfessional[],
  serviceIds: readonly string[],
  locationId: string | null,
): PublicProfessional[] =>
  professionals.filter(
    (professional) => worksAt(professional, locationId) && serviceIds.every((id) => performs(professional, id)),
  );

/** R240: a service nobody performs (anywhere) can't be booked online. */
export const isBookable = (professionals: readonly PublicProfessional[], serviceId: string): boolean =>
  professionals.some((professional) => performs(professional, serviceId));

/** R240: a branch is only offered if every chosen service has someone there. */
export const locationServes = (
  professionals: readonly PublicProfessional[],
  locationId: string,
  serviceIds: readonly string[],
): boolean => serviceIds.every((id) => qualifiedFor(professionals, id, locationId).length > 0);

/**
 * R200: the chosen slot's plan, expanded back to one professional per service —
 * what the booking request sends, so the visit booked is the one shown.
 */
export function professionalIdsFromSlot(slot: VisitSlot, serviceIds: readonly string[]): string[] {
  return serviceIds.map(
    (serviceId) => slot.segments.find((segment) => segment.serviceIds.includes(serviceId))?.professionalId ?? "any",
  );
}

export type BookingStepId = "place" | "start" | "services" | "professional" | "time" | "details" | "verify";

/** R640: what the customer chooses first — what's done, who does it, or when. */
export type BookingMode = "service" | "professional" | "time";

/**
 * The services bookable online where the visit will be: offered at the place
 * (R630) and done by someone at the branch (R150/R240) — all of them before
 * that's known. A home visit has no branch.
 */
export const bookableAt = <T extends { id: string; place: ServicePlace }>(
  services: readonly T[],
  professionals: readonly PublicProfessional[],
  place: VisitPlace | null,
  locationId: string | null = null,
): T[] =>
  services.filter(
    (service) =>
      (place === null || offeredAt(service.place, place)) &&
      qualifiedFor(professionals, service.id, place === "customer" ? null : locationId).length > 0,
  );

/** R640: the people a customer can start with — anyone who performs something bookable there. */
export const peopleOffering = (
  services: readonly { id: string; place: ServicePlace }[],
  professionals: readonly PublicProfessional[],
  place: VisitPlace | null,
  locationId: string | null,
): PublicProfessional[] => {
  const atBranch = place === "customer" ? null : locationId;
  const bookable = bookableAt(services, professionals, place, atBranch);
  return professionals.filter(
    (professional) => worksAt(professional, atBranch) && bookable.some((service) => performs(professional, service.id)),
  );
};

/**
 * R640: the ways to start a booking that mean something here. By service is
 * always one. By professional, when customers choose who serves them (R440)
 * and there is more than one person to choose. By time, when there is
 * something to choose after the time (a service or a person) — otherwise it is
 * the same flow as by service. One way left means the step isn't asked.
 */
export function bookingModes(input: {
  services: readonly { id: string; place: ServicePlace }[];
  professionals: readonly PublicProfessional[];
  place: VisitPlace | null;
  locationId: string | null;
  customersChooseProfessional: boolean;
}): BookingMode[] {
  const bookable = bookableAt(input.services, input.professionals, input.place, input.locationId);
  const choosePerson =
    input.customersChooseProfessional &&
    peopleOffering(input.services, input.professionals, input.place, input.locationId).length > 1;
  return [
    "service",
    ...(choosePerson ? (["professional"] as const) : []),
    ...(bookable.length > 1 || choosePerson ? (["time"] as const) : []),
  ];
}

/**
 * R440: the booking flow's steps, leaving out any with nothing to choose —
 * services when only one can be booked (it's picked for the customer), the
 * branch when there's one (R150), and the professional when the business has
 * turned that choice off or no chosen service has more than one person who
 * can do it there. Before any service is picked, the professional step is
 * counted in if *some* service would need it, so the progress bar doesn't
 * grow a step the moment one is ticked.
 *
 * R640: the order follows what the customer starts with. By service (and
 * before they've said): services, professional, time. By professional: the
 * person, their services (left out when they do only one), time. By time:
 * the start, services, professional.
 *
 * *Where?* comes first and is one step: the branch (R150) or the customer's
 * address (R630), asked only when there's more than one of those.
 */
export function bookingSteps(input: {
  services: readonly { id: string; place: ServicePlace }[];
  professionals: readonly PublicProfessional[];
  serviceIds: readonly string[];
  locationId: string | null;
  customersChooseProfessional: boolean;
  /** R150/R630: more than one branch, or the business and the customer's address — "Where?" comes first. */
  asksWhere: boolean;
  /** R630: null until chosen. */
  place: VisitPlace | null;
  /** R640: there's more than one way to start, so it's asked. */
  asksMode: boolean;
  /** R640: null until chosen. */
  mode: BookingMode | null;
  /** R640: the person chosen first, by professional. */
  professionalId: string | null;
}): BookingStepId[] {
  // R630: only what's offered where the visit will be
  const bookable = bookableAt(input.services, input.professionals, input.place, input.locationId);
  const considered = input.serviceIds.length > 0 ? input.serviceIds : bookable.map((service) => service.id);
  const realChoice =
    input.customersChooseProfessional &&
    considered.some((id) => qualifiedFor(input.professionals, id, input.locationId).length > 1);
  const services = bookable.length === 1 ? [] : (["services"] as const);
  const professional = realChoice ? (["professional"] as const) : [];

  const prefix: BookingStepId[] = [
    ...(input.asksWhere ? (["place"] as const) : []),
    ...(input.asksMode ? (["start"] as const) : []),
  ];
  const suffix: BookingStepId[] = ["details", "verify"];

  if (input.mode === "professional") {
    const person = input.professionals.find((candidate) => candidate.id === input.professionalId);
    const theirs = person ? bookable.filter((service) => performs(person, service.id)) : bookable;
    return [
      ...prefix,
      "professional",
      ...(theirs.length === 1 ? [] : (["services"] as const)),
      "time",
      ...suffix,
    ];
  }
  if (input.mode === "time") {
    return [...prefix, "time", ...services, ...professional, ...suffix];
  }
  return [...prefix, ...services, ...professional, "time", ...suffix];
}

/** R440: with one bookable service the flow skips choosing it — this is the one it picks. */
export function onlyBookableService(
  services: readonly { id: string }[],
  professionals: readonly PublicProfessional[],
): string | null {
  const bookable = services.filter((service) => isBookable(professionals, service.id));
  return bookable.length === 1 ? (bookable[0]?.id ?? null) : null;
}

/**
 * R630: the places a visit can still be booked at — those with something
 * bookable there that also covers every service already chosen (say, from a
 * service's own Book button). One place means "Where?" isn't asked.
 */
export function offeredPlaces(
  services: readonly { id: string; place: ServicePlace }[],
  professionals: readonly PublicProfessional[],
  chosenIds: readonly string[],
): VisitPlace[] {
  const places: VisitPlace[] = ["business", "customer"];
  return places.filter((place) => {
    const bookableThere = services.filter((service) => offeredAt(service.place, place) && isBookable(professionals, service.id));
    return bookableThere.length > 0 && chosenIds.every((id) => bookableThere.some((service) => service.id === id));
  });
}
