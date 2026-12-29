"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MAX_SERVICES_PER_BOOKING, localized, localizedAddress, offeredAt } from "@booking/shared-types";
import type {
  Location,
  OpeningHours,
  PublicProfessional,
  Service,
  ServiceCategory,
  Visit,
  VisitPlace,
  VisitSlot,
} from "@booking/shared-types";
import { translator, type Locale, type Messages } from "@/i18n/locales";
import { fetchAvailability, fetchProfessionals, holdSlot, releaseHold, submitBooking, type FailureReason } from "@/lib/actions";
import { addDays, earliestBookableDate, formatInstant, todayInTimezone, wallClock } from "@/lib/tenant-time";
import { postToHost } from "@/lib/embed";
import { useLocaleHref } from "@/lib/useLocaleHref";
import {
  bookableAt,
  bookingModes,
  bookingSteps,
  locationServes,
  isBookable,
  offeredPlaces,
  onlyBookableService,
  peopleOffering,
  performs,
  professionalIdsFromSlot,
  type BookingMode,
  type BookingStepId,
} from "@/lib/visit-booking";
import { useStartFit } from "@/lib/useStartFit";
import { firstOpenDay, isClosedOn } from "@/lib/opening-days";
import { clearWizard, loadWizard, saveWizard, type CodeSent, type WizardState } from "@/lib/wizard-storage";
import { StepProgress } from "./StepProgress";
import { WizardRecap } from "./WizardRecap";
import { UnavailableNotice } from "./UnavailableNotice";
import { StepPlace } from "./StepPlace";
import { StepStart } from "./StepStart";
import { StepStartTime } from "./StepStartTime";
import { StepProfessionalPick } from "./StepProfessionalPick";
import { StepServices } from "./StepServices";
import { StepProfessional } from "./StepProfessional";
import { StepDateTime } from "./StepDateTime";
import { StepDetails } from "./StepDetails";
import { StepVerify } from "./StepVerify";
import { ConfirmationPanel } from "./ConfirmationPanel";

interface BookingWizardProps {
  services: Service[];
  /** R510: the headings the services step groups under. */
  serviceCategories: ServiceCategory[];
  locations: Location[];
  /** R240: everyone, with the services they perform. */
  professionals: PublicProfessional[];
  preselectedServiceIds: string[];
  // R150: the branch a "Book at …" button was pressed on
  preselectedLocationId?: string;
  timezone: string;
  /** R280: how soon a booking may start; days before that can't be picked. */
  minNoticeMinutes: number;
  /** R290: how many days ahead the salon takes online bookings. */
  maxAdvanceDays: number;
  /** The weekly opening hours: closed days are greyed out, and the booking opens on the first open one. */
  openingHours: OpeningHours[];
  /** R440: false = no professional step, and no names anywhere in the flow. */
  customersChooseProfessional: boolean;
  locale: Locale;
  defaultLocale: string;
  messages: Messages;
  /** R410: framed by a salon's own website (the /embed pages). */
  embedded?: boolean;
  /** R630: the salon's name for "At {salon}", and its home-visit fee ("0" = none). */
  salonName: string;
  homeVisitFee: string;
}

export interface BookingDraft {
  /** R630: where the visit takes place; null until chosen on a salon that asks. */
  place: VisitPlace | null;
  /** R640: what the customer chose to start with; null until chosen on a salon that asks. */
  mode: BookingMode | null;
  /** R640: by professional — the person chosen first, who does the whole visit. */
  professionalId: string | null;
  /** R640: by time — the start chosen first (an ISO instant), before there's a plan for it. */
  startAt: string | null;
  // R210: one to five, in the order they'll be performed
  serviceIds: string[];
  locationId: string | null;
  /** R200: aligned with serviceIds; null = any qualified professional. */
  professionalIds: (string | null)[];
  date: string;
  /** The chosen start time and the plan behind it. */
  slot: VisitSlot | null;
  /** R250: the hold on that time, once the API has granted it. */
  hold: { id: string; expiresAt: string } | null;
}

export interface Confirmation {
  visit: Visit;
  manageUrl: string;
  /** R270: the link also went to the customer's phone by SMS. */
  linkTexted: boolean;
  phoneNumber: string;
}

// R270: no email — the verified phone is how the customer gets their link
export interface CustomerDetails {
  userName: string;
  phoneNumber: string;
  // R630: only for a visit at the customer's address
  customerAddress?: string;
  customerAddressDetails?: string;
  customerAddressNote?: string;
}

// Restoring runs before the first paint, so a language switch doesn't flash
// step 1 before jumping back. (A layout effect is a no-op on the server.)
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** R630: how many of these services the home-visit fee applies to. */
const feeCoverage = (services: readonly Service[]): "all" | "some" | "none" => {
  const applying = services.filter((service) => service.homeVisitFeeApplies).length;
  return applying === 0 ? "none" : applying === services.length ? "all" : "some";
};

export function BookingWizard({
  services,
  serviceCategories,
  locations,
  professionals: allProfessionals,
  preselectedServiceIds,
  preselectedLocationId,
  timezone,
  minNoticeMinutes,
  maxAdvanceDays,
  openingHours,
  customersChooseProfessional,
  locale,
  defaultLocale,
  messages,
  embedded = false,
  salonName,
  homeVisitFee,
}: BookingWizardProps) {
  const t = useMemo(() => translator(messages), [messages]);
  const text = useCallback(
    (plain: string, i18n: unknown) => localized(plain, i18n, locale, defaultLocale),
    [locale, defaultLocale],
  );

  // R630: "Where?" only when both places are possible for what's already chosen;
  // otherwise the one possible place is taken (a home-only service never offers the salon)
  const [places] = useState(() =>
    offeredPlaces(
      services,
      allProfessionals,
      preselectedServiceIds.filter((id) => isBookable(allProfessionals, id)),
    ),
  );
  // R150: a "Book at …" button has chosen the branch — and so the business
  const branchPicked = !!preselectedLocationId && places.includes("business");
  // R150/R630: one "Where?" step for the branch and the customer's address, asked
  // only when there's more than one answer
  const branchChoice = places.includes("business") && locations.length > 1 && !branchPicked;
  const asksWhere = !branchPicked && (places.length > 1 || branchChoice);
  const fixedPlace: VisitPlace | null = branchPicked
    ? "business"
    : places.length > 1
      ? null
      : (places[0] ?? "business");
  // The branch a visit at the business starts with (R150), and goes back to
  const defaultLocationId = preselectedLocationId ?? (locations.length === 1 ? (locations[0]?.id ?? null) : null);

  // R640: a service's own Book button has already said what comes first
  const [preselected] = useState(() => preselectedServiceIds.some((id) => isBookable(allProfessionals, id)));
  const modesFor = useCallback(
    (place: VisitPlace | null, locationId: string | null): BookingMode[] =>
      preselected
        ? ["service"]
        : bookingModes({ services, professionals: allProfessionals, place, locationId, customersChooseProfessional }),
    [preselected, services, allProfessionals, customersChooseProfessional],
  );
  /** R640: the way of booking in effect — by service wherever there's no choice of how to start. */
  const modeOf = useCallback(
    (picked: Pick<BookingDraft, "place" | "locationId" | "mode">): BookingMode | null =>
      modesFor(picked.place, picked.locationId).length > 1 ? picked.mode : "service",
    [modesFor],
  );

  // R440: only the steps with something to choose, for what's been picked so far
  const stepsFor = useCallback(
    (picked: Pick<BookingDraft, "serviceIds" | "locationId" | "place" | "mode" | "professionalId">): BookingStepId[] =>
      bookingSteps({
        services,
        professionals: allProfessionals,
        serviceIds: picked.serviceIds,
        locationId: picked.locationId,
        customersChooseProfessional,
        asksWhere,
        place: picked.place,
        asksMode: modesFor(picked.place, picked.locationId).length > 1,
        mode: modeOf(picked),
        professionalId: picked.professionalId,
      }),
    [services, allProfessionals, customersChooseProfessional, asksWhere, modesFor, modeOf],
  );

  // R160: "book another" starts over in the language being read
  const bookHref = useLocaleHref()("/book");

  // Which days the business is closed (by its hours; today once it has closed),
  // and the first open one — where the booking opens, rather than on a today
  // that has nothing left.
  const today = todayInTimezone(timezone);
  const lastDate = addDays(today, maxAdvanceDays);
  const nowClock = wallClock(new Date().toISOString(), timezone);
  // R280: with days of notice asked for, the days before it have no times either
  const earliestDate = earliestBookableDate(minNoticeMinutes, timezone);
  const isClosed = useCallback(
    (date: string) => date < earliestDate || isClosedOn(date, openingHours, today, nowClock),
    [earliestDate, openingHours, today, nowClock],
  );
  const openingDay = () => firstOpenDay(today, lastDate, isClosed);
  // Until the customer picks a day themselves, a day with no times at all moves on to the next open one
  const [dayPicked, setDayPicked] = useState(false);
  const autoDays = useRef(0);
  const onNoTimes = () => {
    if (dayPicked || autoDays.current >= 14) return;
    const next = firstOpenDay(addDays(draft.date, 1), lastDate, isClosed);
    if (next <= draft.date) return;
    autoDays.current += 1;
    update({ date: next, slot: null, startAt: null });
  };

  const [stepIndex, setStepIndex] = useState(0);
  // Bumped when a saved draft is put back, so the service step starts over from
  // it (R510: the categories holding its services open).
  const [restoreCount, setRestoreCount] = useState(0);
  const [draft, setDraft] = useState<BookingDraft>(() => {
    // A deep link can't preselect something that can't be booked (R240/R210).
    // R440: with only one service to book (where the visit will be), it's chosen already.
    // (With "Where?" to answer first, choosing there picks it.)
    const only = asksWhere
      ? null
      : onlyBookableService(bookableAt(services, allProfessionals, fixedPlace, defaultLocationId), allProfessionals);
    const serviceIds = only
      ? [only]
      : preselectedServiceIds.filter((id) => isBookable(allProfessionals, id)).slice(0, MAX_SERVICES_PER_BOOKING);
    return {
      place: fixedPlace,
      mode: null,
      professionalId: null,
      startAt: null,
      serviceIds,
      locationId: fixedPlace === "customer" ? null : defaultLocationId,
      professionalIds: serviceIds.map(() => null),
      date: openingDay(),
      slot: null,
      hold: null,
    };
  });

  // R150: the branch's staff (plus those at every branch)
  const [professionals, setProfessionals] = useState<PublicProfessional[] | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [submitError, setSubmitError] = useState<FailureReason | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Held between the details step and the verification that gates the booking.
  const [details, setDetails] = useState<CustomerDetails | null>(null);
  // The last code sent, so the code step neither re-sends on return nor lets a
  // resend through before its cooldown.
  const [codeSent, setCodeSent] = useState<CodeSent | null>(null);

  // R250: a hold request is in flight; Continue waits for it
  const [isHolding, setIsHolding] = useState(false);
  // R490: the API refused because the salon is paused — the page was rendered
  // from a cached copy that didn't know yet. Shown instead of the flow.
  const [paused, setPaused] = useState(false);
  // R250: the picked time went to someone else — say so and refresh the times
  const [slotTaken, setSlotTaken] = useState(false);
  const [slotsVersion, setSlotsVersion] = useState(0);
  // Each pick (or clear) supersedes the one before: a hold that comes back for a
  // pick that's no longer current is released rather than applied.
  const holdRequest = useRef(0);
  // R640: what the by-time hold was last taken for, so it's taken once per choice
  const heldFor = useRef<string | null>(null);

  const steps = useMemo(
    () =>
      stepsFor({
        serviceIds: draft.serviceIds,
        locationId: draft.locationId,
        place: draft.place,
        mode: draft.mode,
        professionalId: draft.professionalId,
      }),
    [stepsFor, draft.serviceIds, draft.locationId, draft.place, draft.mode, draft.professionalId],
  );
  const modes = useMemo(() => modesFor(draft.place, draft.locationId), [modesFor, draft.place, draft.locationId]);
  const mode = modeOf(draft);
  // R630/R150: the services bookable where the visit will be — at the place, and at the branch
  const placeServices = useMemo(
    () => bookableAt(services, allProfessionals, draft.place, draft.locationId),
    [services, allProfessionals, draft.place, draft.locationId],
  );
  const step = steps[stepIndex] ?? steps[0] ?? "time";

  // Survive a language switch (and a reload): the page re-mounts under the other
  // locale, so progress is put back from this tab's storage.
  const skipSave = useRef(false);
  useBeforePaint(() => {
    // Under StrictMode this runs twice; the first commit's save must not
    // overwrite what the second run is about to read.
    skipSave.current = true;
    const saved = loadWizard();
    if (!saved) return;
    if (saved.confirmation) {
      setConfirmation(saved.confirmation);
      return;
    }
    const restored = restorable(saved);
    if (!restored) return;
    setDraft(restored.draft);
    setDetails(restored.details);
    setCodeSent(restored.codeSent);
    setStepIndex(restored.stepIndex);
    setRestoreCount((count) => count + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    saveWizard({ stepIndex, stepId: step, draft, details, codeSent, confirmation });
  }, [stepIndex, step, draft, details, codeSent, confirmation]);

  /** A saved state that still fits this page's services, branches and staff — anything off, and it's dropped. */
  function restorable(saved: WizardState): WizardState | null {
    const shaped = Array.isArray(saved.draft.serviceIds) && Array.isArray(saved.draft.professionalIds);
    if (!shaped) return null;
    // R630: a draft from before "Where?" existed, or one that no longer fits this salon
    let d: BookingDraft = {
      ...saved.draft,
      place: saved.draft.place ?? fixedPlace,
      // R640: a draft from before there was a choice of how to start was by service
      mode: saved.draft.mode === undefined ? "service" : saved.draft.mode,
      professionalId: saved.draft.professionalId ?? null,
      startAt: typeof saved.draft.startAt === "string" ? saved.draft.startAt : null,
    };
    if (fixedPlace !== null && d.place !== fixedPlace) return null;
    // R640: a way of starting this salon no longer offers starts over
    if (d.mode !== null && !modesFor(d.place, d.locationId).includes(d.mode)) return null;
    if (d.professionalId !== null && !allProfessionals.some((p) => p.id === d.professionalId)) return null;
    // R440: a choice the business has since turned off is dropped — "any" instead;
    // and with one service left to book, it's the one booked.
    if (!customersChooseProfessional) d = { ...d, professionalIds: d.professionalIds.map(() => null) };
    const only = onlyBookableService(bookableAt(services, allProfessionals, d.place, d.locationId), allProfessionals);
    if (only && d.serviceIds.length === 0) d = { ...d, serviceIds: [only], professionalIds: [null] };
    // The restored draft's steps, which can differ from this render's.
    const steps = stepsFor(d);
    const fits =
      d.serviceIds.length <= MAX_SERVICES_PER_BOOKING &&
      d.serviceIds.every(
        (id) =>
          services.some((service) => service.id === id && (d.place === null || offeredAt(service.place, d.place))) &&
          isBookable(allProfessionals, id),
      ) &&
      d.professionalIds.length === d.serviceIds.length &&
      d.professionalIds.every((id) => id === null || allProfessionals.some((p) => p.id === id)) &&
      (d.locationId === null || locations.some((location) => location.id === d.locationId)) &&
      Number.isInteger(saved.stepIndex) &&
      saved.stepIndex >= 0 &&
      (saved.stepId !== undefined || saved.stepIndex < steps.length);
    if (!fits) return null;

    const timeStep = steps.indexOf("time");
    const detailsStep = steps.indexOf("details");
    const restoredMode = modeOf(d);
    // By step, not position: the restored flow can have dropped (or gained) a
    // step before it. A step no longer offered starts the flow over.
    const savedStep = saved.stepId === undefined ? saved.stepIndex : steps.indexOf(saved.stepId);
    let stepIndex = Math.max(savedStep, 0);
    let draft = d;
    // A day that has gone by: back to picking a time, from today.
    if (draft.date < todayInTimezone(timezone)) {
      draft = { ...draft, date: openingDay(), slot: null, hold: null, startAt: null };
    }
    // Nothing past a choice not yet made — where, how to start, the person, the time
    const whereAnswered =
      d.place === "customer" || (d.place === "business" && (!branchChoice || d.locationId !== null));
    if (!whereAnswered) stepIndex = Math.min(stepIndex, steps.indexOf("place"));
    if (restoredMode === null) stepIndex = Math.min(stepIndex, steps.indexOf("start"));
    if (restoredMode === "professional" && !draft.professionalId) stepIndex = Math.min(stepIndex, steps.indexOf("professional"));
    // By time, the plan (and its hold) is taken on reaching the details step
    if (restoredMode === "time" ? !draft.startAt : !draft.slot) stepIndex = Math.min(stepIndex, timeStep);
    if (!saved.details) stepIndex = Math.min(stepIndex, detailsStep);
    return { ...saved, stepIndex, draft };
  }

  // Only the professional step uses the branch's staff; R440 can leave it out.
  // R640: starting with a person, or with a time, the step works from what's already known.
  const offersProfessionalStep = steps.includes("professional") && mode === "service";
  useEffect(() => {
    if (!offersProfessionalStep) return;
    let cancelled = false;
    setProfessionals(null);
    void fetchProfessionals(draft.locationId ?? undefined).then((result) => {
      if (cancelled) return;
      setProfessionals(result.ok ? result.professionals : []);
    });
    return () => {
      cancelled = true;
    };
  }, [draft.locationId, offersProfessionalStep]);

  const selectedServices = useMemo(
    () => draft.serviceIds.map((id) => services.find((service) => service.id === id)).filter((s): s is Service => !!s),
    [draft.serviceIds, services],
  );
  const selectedLocation = locations.find((location) => location.id === draft.locationId) ?? null;

  // R160: names resolved once, so every step and the confirmation say the same thing
  const professionalName = useCallback(
    (id: string | null) => {
      // R440: a business that books services, not people, never names anyone
      if (!customersChooseProfessional) return null;
      const professional = allProfessionals.find((candidate) => candidate.id === id);
      return professional ? text(professional.name, professional.nameI18n) : null;
    },
    [allProfessionals, text, customersChooseProfessional],
  );
  const serviceName = useCallback(
    (id: string) => {
      const service = services.find((candidate) => candidate.id === id);
      return service ? text(service.name, service.nameI18n) : "";
    },
    [services, text],
  );

  const update = (patch: Partial<BookingDraft>) => {
    // R250: letting go of a time lets go of its hold, so others can have it now
    // rather than in ten minutes.
    if ("slot" in patch && patch.slot === null) {
      heldFor.current = null;
      holdRequest.current += 1;
      setIsHolding(false);
      if (draft.hold) void releaseHold(draft.hold.id);
      patch = { ...patch, hold: null };
    }
    setDraft((current) => ({ ...current, ...patch }));
  };

  const timeOf = (slot: VisitSlot) => wallClock(slot.startAt, timezone);

  // R250: picking a time holds it. The selection shows at once; the hold catches up.
  const pickSlot = async (slot: VisitSlot) => {
    const request = ++holdRequest.current;
    const previous = draft.hold;
    setSlotTaken(false);
    setDraft((current) => ({ ...current, slot, hold: null }));
    setIsHolding(true);

    const result = await holdSlot({
      serviceIds: draft.serviceIds,
      professionalIds: professionalIdsFromSlot(slot, draft.serviceIds),
      locationId: draft.locationId ?? undefined,
      date: draft.date,
      time: timeOf(slot),
      replaceHoldId: previous?.id,
      place: draft.place ?? undefined,
    });

    if (request !== holdRequest.current) {
      if (result.ok) void releaseHold(result.holdId);
      return;
    }
    setIsHolding(false);

    if (result.ok) {
      // The plan actually held — re-planned just now, so it may name someone else.
      setDraft((current) => ({ ...current, slot: result.slot, hold: { id: result.holdId, expiresAt: result.expiresAt } }));
    } else if (result.reason === "paused") {
      setPaused(true);
    } else if (result.reason === "conflict") {
      setDraft((current) => ({ ...current, slot: null, hold: null }));
      setSlotTaken(true);
      setSlotsVersion((version) => version + 1);
    }
    // Anything else (a hold limit, a network blip): carry on without a hold.
    // The booking re-checks the time when it's made (R260).
  };

  // R640/R250: by time, the start was chosen before what fills it. Reaching the
  // details step plans and holds it; if it's gone meanwhile, back to the times.
  const holdStart = async (startAt: string) => {
    const request = ++holdRequest.current;
    setSlotTaken(false);
    setIsHolding(true);
    const base = {
      serviceIds: draft.serviceIds,
      locationId: draft.locationId ?? undefined,
      date: draft.date,
      place: draft.place ?? undefined,
    };
    const result = await holdSlot({
      ...base,
      professionalIds: draft.professionalIds.map((id) => id ?? "any"),
      time: wallClock(startAt, timezone),
      replaceHoldId: draft.hold?.id,
    });
    if (request !== holdRequest.current) {
      if (result.ok) void releaseHold(result.holdId);
      return;
    }
    if (result.ok) {
      setIsHolding(false);
      setDraft((current) => ({ ...current, slot: result.slot, hold: { id: result.holdId, expiresAt: result.expiresAt } }));
      return;
    }
    if (result.reason === "paused") {
      setIsHolding(false);
      setPaused(true);
      return;
    }
    // A hold limit or a blip: carry on without a hold while the time is still free (the booking re-checks, R260)
    let slot: VisitSlot | null = null;
    if (result.reason !== "conflict") {
      const open = await fetchAvailability({ ...base, professionalIds: draft.professionalIds });
      if (request !== holdRequest.current) return;
      slot = open.ok ? (open.slots.find((candidate) => candidate.startAt === startAt) ?? null) : null;
    }
    setIsHolding(false);
    if (slot) {
      setDraft((current) => ({ ...current, slot }));
      return;
    }
    setDraft((current) => ({ ...current, slot: null, hold: null, startAt: null }));
    setSlotTaken(true);
    setSlotsVersion((version) => version + 1);
    goTo(steps.indexOf("time"), "replace");
  };

  useEffect(() => {
    if (step !== "details" || mode !== "time" || !draft.startAt || draft.slot) return;
    const key = JSON.stringify([draft.startAt, draft.serviceIds, draft.professionalIds, draft.locationId, draft.place]);
    if (heldFor.current === key) return;
    heldFor.current = key;
    void holdStart(draft.startAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, mode, draft.startAt, draft.slot, draft.serviceIds, draft.professionalIds, draft.locationId, draft.place]);

  // R640: by time, what fits the chosen start — asked while services and the person are chosen
  const { fit, pending: fitPending } = useStartFit(
    mode === "time" && draft.startAt && (step === "services" || step === "professional")
      ? {
          date: draft.date,
          time: wallClock(draft.startAt, timezone),
          serviceIds: draft.serviceIds,
          locationId: draft.locationId ?? undefined,
          place: draft.place ?? undefined,
          holdId: draft.hold?.id,
        }
      : null,
  );
  // R640: by professional, the person chosen first
  const person = mode === "professional" ? (allProfessionals.find((p) => p.id === draft.professionalId) ?? null) : null;
  // Services whose step comes after everything is cleared: only one bookable one is picked for the customer (R440)
  const autoPicked = (): string[] => {
    const only = onlyBookableService(placeServices, allProfessionals);
    return only ? [only] : [];
  };
  const chosenStart = draft.slot?.startAt ?? (mode === "time" ? draft.startAt : null);

  // Each step is its own history entry (?step=…), so the phone's Back gesture
  // goes back a step instead of off the page and out of the booking. Moving on
  // pushes an entry; Back (ours or the browser's) pops one. `pendingNav` says
  // how the next step change is written; the effect below does the writing,
  // once the step it lands on is known.
  const pendingNav = useRef<"push" | "replace" | null>("replace");
  // The steps of the history entries this page has written, and which one is
  // current. Kept here, not in history.state: Next's router rewrites that
  // state (after a server action, say) and drops anything of ours.
  const historyStack = useRef<BookingStepId[]>([]);
  const historyPos = useRef(0);
  const goTo = (index: number, how: "push" | "replace" = "push") => {
    pendingNav.current = how;
    setStepIndex(Math.max(0, index));
  };
  const goNext = () => goTo(Math.min(stepIndex + 1, steps.length - 1));
  const goBack = () => {
    // An entry of ours to go back to: let the browser do it, so its own Back agrees
    if (historyPos.current > 0) window.history.back();
    else goTo(stepIndex - 1, "replace");
  };

  const confirm = async (
    collected: CustomerDetails,
    verificationToken: string,
  ) => {
    const slot = draft.slot;
    if (!slot) return;
    setIsSubmitting(true);
    setSubmitError(null);

    const result = await submitBooking({
      serviceIds: draft.serviceIds,
      professionalIds: professionalIdsFromSlot(slot, draft.serviceIds),
      locationId: draft.locationId ?? undefined,
      date: draft.date,
      time: timeOf(slot),
      ...collected,
      verificationToken,
      holdId: draft.hold?.id,
      place: draft.place ?? undefined,
    });
    setIsSubmitting(false);

    if (!result.ok) {
      if (result.reason === "paused") {
        setPaused(true);
        return;
      }
      setSubmitError(result.reason);

      if (result.reason === "conflict") {
        update({ slot: null, ...(mode === "time" ? { startAt: null } : {}) });
        goTo(steps.indexOf("time"), "replace");
      }
      return;
    }

    setConfirmation({
      visit: result.visit,
      manageUrl: result.manageUrl,
      linkTexted: result.linkTexted,
      phoneNumber: collected.phoneNumber,
    });
    // R410: lets the salon's own page react (say, thank the customer). No manage link: it is a credential.
    if (embedded) postToHost({ type: "booking-widget:booked", startAt: result.visit.startAt });
  };

  // Writes the step into the URL and history after each change (see goTo)
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  const confirmedRef = useRef(false);
  confirmedRef.current = confirmation !== null;
  useEffect(() => {
    const url = new URL(window.location.href);
    if (confirmation) {
      // Booked: the URL no longer names a step
      if (url.searchParams.has("step")) {
        url.searchParams.delete("step");
        window.history.replaceState(null, "", url);
      }
      return;
    }
    const how = pendingNav.current;
    pendingNav.current = null;
    if (!how && url.searchParams.get("step") === step) return;
    url.searchParams.set("step", step);
    if (how === "push") {
      historyPos.current += 1;
      // Moving on from an earlier entry drops the ones ahead of it, as the browser does
      historyStack.current = [...historyStack.current.slice(0, historyPos.current), step];
      window.history.pushState(window.history.state, "", url);
    } else {
      historyStack.current[historyPos.current] = step;
      window.history.replaceState(window.history.state, "", url);
    }
  }, [step, stepIndex, confirmation]);

  // The browser's Back and Forward: to the step that entry names
  useEffect(() => {
    const onPop = () => {
      const named = new URLSearchParams(window.location.search).get("step") as BookingStepId | null;
      if (!named || confirmedRef.current) return;
      // Which of our entries this is: the one behind (Back), the one ahead (Forward), or wherever it is
      const stack = historyStack.current;
      const pos = historyPos.current;
      historyPos.current =
        stack[pos - 1] === named ? pos - 1 : stack[pos + 1] === named ? pos + 1 : Math.max(0, stack.lastIndexOf(named));
      const index = stepsRef.current.indexOf(named);
      pendingNav.current = null;
      // A step the flow no longer has (an earlier choice changed it): the nearest before it
      setStepIndex((current) => (index >= 0 ? index : Math.min(current, stepsRef.current.length - 1)));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Every step opens at its top — heading and progress in view — however far
  // down the last tap was (a time low on the page, say)
  const rootRef = useRef<HTMLDivElement>(null);
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    const top = rootRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: Math.max(0, window.scrollY + top - 96), behavior: reduce ? "auto" : "smooth" });
    }
  }, [stepIndex]);

  if (paused) {
    return <UnavailableNotice heading={t("booking.pausedHeading")} body={t("booking.pausedBody")} />;
  }

  if (confirmation) {
    return (
      <ConfirmationPanel
        confirmation={confirmation}
        timezone={timezone}
        locale={locale}
        t={t}
        text={text}
        // R410: the manage page belongs in its own tab, not inside the salon's site
        manageInNewTab={embedded}
        showProfessionals={customersChooseProfessional}
        onBookAnother={() => {
          // A clean start: no saved progress, no deep-link preselection.
          clearWizard();
          // Embedded, start over on this same embed page (keeping only whether it
          // is the overlay); otherwise on the booking page.
          if (embedded) {
            const overlay = new URLSearchParams(window.location.search).get("overlay");
            window.location.assign(window.location.pathname + (overlay ? `?overlay=${encodeURIComponent(overlay)}` : ""));
          } else {
            window.location.assign(bookHref);
          }
        }}
      />
    );
  }

  return (
    <div ref={rootRef} className="flex flex-col gap-6">
      <h1 className="text-sm font-semibold text-primary">{t("booking.title")}</h1>
      <StepProgress
        steps={steps.map((id) => t(`booking.steps.${id}`))}
        current={stepIndex}
        label={t("booking.stepOf", { current: stepIndex + 1, total: steps.length })}
        onSelect={(index) => goTo(index)}
      />

      {/* What's been picked so far. The details step shows the full summary instead. */}
      {/* R440: also on a first step when the service was picked for the customer. */}
      {step !== "place" && step !== "services" && step !== "details" && (
        <WizardRecap
          label={t("booking.summary.heading")}
          items={[
            // R630
            draft.place === "customer" ? t("booking.place.customer") : "",
            // R640: the person started with
            person && stepIndex > steps.indexOf("professional") ? (professionalName(person.id) ?? "") : "",
            selectedServices.map((service) => text(service.name, service.nameI18n)).join(", "),
            locations.length > 1 && selectedLocation && draft.place !== "customer"
              ? text(selectedLocation.name, selectedLocation.nameI18n)
              : "",
            chosenStart && stepIndex > steps.indexOf("time") ? formatInstant(chosenStart, timezone, locale) : "",
          ].filter((item) => item !== "")}
        />
      )}

      {submitError === "conflict" && (
        <div className="alert alert-soft alert-warning" role="alert">
          {t("booking.details.slotTaken")}
        </div>
      )}

      {step === "place" && (
        <StepPlace
          branches={branchChoice ? locations : []}
          atBusiness={places.includes("business")}
          atHome={places.includes("customer")}
          salonAddress={
            locations.length === 1 && locations[0] ? localizedAddress(locations[0], text) : null
          }
          salonName={salonName}
          selectedKey={
            draft.place === "customer"
              ? "customer"
              : draft.place === "business"
                ? branchChoice
                  ? draft.locationId
                  : "business"
                : null
          }
          // R240: a branch has to do everything already chosen (say, from a Book button)
          serves={(locationId) => locationServes(allProfessionals, locationId, draft.serviceIds)}
          homeVisitFee={homeVisitFee}
          // R630: whether the fee applies to all, some or none of what's offered at the customer's address
          feeApplies={feeCoverage(services.filter((s) => offeredAt(s.place, "customer")))}
          onSelect={(place, locationId) => {
            // One visit, one place: services not bookable there are let go; a home visit has no branch.
            // R440: with one service bookable there, it's chosen (its step is left out).
            const atBranch = place === "customer" ? null : (locationId ?? defaultLocationId);
            const offeredThere = bookableAt(services, allProfessionals, place, atBranch);
            const only = onlyBookableService(offeredThere, allProfessionals);
            const kept = only ? [only] : draft.serviceIds.filter((id) => offeredThere.some((s) => s.id === id));
            const moved = place !== draft.place || atBranch !== draft.locationId;
            update({
              place,
              locationId: atBranch,
              // R640: how to start is asked again — what's offered there can differ
              ...(moved ? { mode: null, professionalId: null, startAt: null } : {}),
              serviceIds: kept,
              professionalIds: kept.map(() => null),
              slot: null,
            });
          }}
          onNext={goNext}
          t={t}
          text={text}
        />
      )}

      {step === "start" && (
        <StepStart
          modes={modes}
          selected={draft.mode}
          onSelect={(picked) => {
            if (picked === draft.mode) return;
            // A different way of starting starts the choices over
            const serviceIds = autoPicked();
            update({
              mode: picked,
              professionalId: null,
              startAt: null,
              serviceIds,
              professionalIds: serviceIds.map(() => null),
              slot: null,
            });
          }}
          onNext={goNext}
          onBack={stepIndex > 0 ? goBack : undefined}
          t={t}
        />
      )}

      {step === "services" && (
        <StepServices
          key={restoreCount}
          services={
            mode === "professional"
              ? // R640: what the person started with does
                placeServices.filter((service) => person !== null && performs(person, service.id))
              : mode === "time"
                ? // R640: what can start at the chosen time, after what's already picked
                  placeServices.filter(
                    (service) => draft.serviceIds.includes(service.id) || !!fit?.serviceIds.includes(service.id),
                  )
                : placeServices
          }
          categories={serviceCategories}
          professionals={allProfessionals}
          selectedIds={draft.serviceIds}
          onChange={(serviceIds) =>
            // A new selection resets who-does-what; nothing chosen yet means "any" —
            // or, started with a person, that person (R640).
            update({
              serviceIds,
              professionalIds: serviceIds.map(() => (mode === "professional" ? draft.professionalId : null)),
              slot: null,
            })
          }
          onNext={goNext}
          onBack={stepIndex > 0 ? goBack : undefined}
          hint={
            mode === "time" && draft.startAt
              ? t("booking.start.servicesAt", { time: formatInstant(draft.startAt, timezone, locale) })
              : undefined
          }
          warning={
            mode === "time" && fit && !fit.fits && draft.serviceIds.length > 0 ? t("booking.start.noLongerFits") : null
          }
          pending={mode === "time" && (fitPending || !fit)}
          t={t}
          text={text}
        />
      )}

      {step === "professional" && mode === "professional" && (
        <StepProfessionalPick
          people={peopleOffering(services, allProfessionals, draft.place, draft.locationId)}
          selectedId={draft.professionalId ?? undefined}
          allowAny={false}
          hint={t("booking.start.professionalFirstHint")}
          empty={t("booking.start.nobody")}
          onSelect={(professionalId) => {
            // R640: the whole visit with them — only what they do, and one thing is picked for the customer
            const chosen = allProfessionals.find((p) => p.id === professionalId);
            const theirs = placeServices.filter((service) => chosen !== undefined && performs(chosen, service.id));
            const only = theirs.length === 1 ? theirs[0]?.id : undefined;
            const serviceIds = only ? [only] : draft.serviceIds.filter((id) => theirs.some((service) => service.id === id));
            update({ professionalId, serviceIds, professionalIds: serviceIds.map(() => professionalId), slot: null });
          }}
          onNext={goNext}
          onBack={stepIndex > 0 ? goBack : undefined}
          t={t}
          text={text}
        />
      )}

      {step === "professional" && mode === "time" && (
        <StepProfessionalPick
          // R640: whoever is free for the whole visit at the chosen time
          people={fit && !fitPending ? allProfessionals.filter((p) => fit.professionalIds.includes(p.id)) : null}
          selectedId={new Set(draft.professionalIds).size === 1 ? (draft.professionalIds[0] ?? null) : null}
          allowAny
          hint={
            draft.startAt ? t("booking.start.freeAt", { time: formatInstant(draft.startAt, timezone, locale) }) : undefined
          }
          empty={t("booking.start.nobody")}
          services={selectedServices}
          onSelect={(professionalId) =>
            update({ professionalIds: draft.serviceIds.map(() => professionalId), slot: null })
          }
          onNext={goNext}
          onBack={stepIndex > 0 ? goBack : undefined}
          t={t}
          text={text}
        />
      )}

      {step === "professional" && mode !== "professional" && mode !== "time" && (
        <StepProfessional
          services={selectedServices}
          professionals={professionals}
          locationId={draft.locationId}
          selectedIds={draft.professionalIds}
          onChange={(professionalIds) => update({ professionalIds, slot: null })}
          onNext={goNext}
          onBack={stepIndex > 0 ? goBack : undefined}
          t={t}
          text={text}
        />
      )}

      {step === "time" && mode === "time" && (
        <StepStartTime
          date={draft.date}
          startAt={draft.startAt}
          locationId={draft.locationId}
          place={draft.place}
          holdId={draft.hold?.id ?? null}
          timezone={timezone}
          earliestDate={earliestDate}
          lastDate={lastDate}
          locale={locale}
          isClosed={isClosed}
          onNoTimes={onNoTimes}
          onPickDate={(date) => {
            setSlotTaken(false);
            setDayPicked(true);
            const serviceIds = autoPicked();
            update({ date, startAt: null, serviceIds, professionalIds: serviceIds.map(() => null), slot: null });
          }}
          onPickStart={(startAt) => {
            setSlotTaken(false);
            if (startAt === draft.startAt) return;
            // What fits depends on the time: the choices after it start over
            const serviceIds = autoPicked();
            update({ startAt, serviceIds, professionalIds: serviceIds.map(() => null), slot: null });
          }}
          slotTaken={slotTaken}
          slotsVersion={slotsVersion}
          onNext={goNext}
          onBack={stepIndex > 0 ? goBack : undefined}
          t={t}
        />
      )}

      {step === "time" && mode !== "time" && (
        <StepDateTime
          draft={draft}
          timezone={timezone}
          earliestDate={earliestDate}
          lastDate={lastDate}
          locale={locale}
          isClosed={isClosed}
          onNoTimes={onNoTimes}
          onPickDate={(date) => {
            setSlotTaken(false);
            setDayPicked(true);
            update({ date, slot: null });
          }}
          onPickSlot={(slot) => void pickSlot(slot)}
          isHolding={isHolding}
          slotTaken={slotTaken}
          slotsVersion={slotsVersion}
          serviceName={serviceName}
          professionalName={professionalName}
          onNext={goNext}
          onBack={stepIndex > 0 ? goBack : undefined}
          t={t}
        />
      )}

      {step === "details" && (
        <StepDetails
          services={selectedServices}
          location={draft.place === "customer" ? null : selectedLocation}
          place={draft.place ?? "business"}
          homeVisitFee={homeVisitFee}
          slot={draft.slot}
          serviceName={serviceName}
          professionalName={professionalName}
          timezone={timezone}
          locale={locale}
          isSubmitting={isSubmitting}
          error={submitError === "conflict" ? null : submitError}
          initial={details}
          onChange={setDetails}
          onSubmit={(collected) => {
            setDetails(collected);
            goNext();
          }}
          onBack={goBack}
          t={t}
          text={text}
        />
      )}

      {step === "verify" && details && (
        <StepVerify
          phoneNumber={details.phoneNumber}
          codeSent={codeSent}
          onCodeSent={setCodeSent}
          onVerified={(verificationToken) => void confirm(details, verificationToken)}
          isBooking={isSubmitting}
          bookingError={submitError === "conflict" ? null : submitError}
          onBack={goBack}
          onChangeNumber={goBack}
          t={t}
        />
      )}
    </div>
  );
}
