import { BadRequestException, Injectable } from "@nestjs/common";
import type {
  AvailabilitySlot,
  BookingConflict,
  OpenStartsQuery,
  StartFit,
  StartFitQuery,
  VisitPlace,
  VisitSlot,
} from "@booking/shared-types";
import type { Prisma } from "../../generated/prisma/index.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { serializeLocalizedText } from "../common/serializers.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import {
  addDaysToDateString,
  dayOfWeekForDateString,
  parseDateOnly,
  parseTimeOfDay,
  zonedDateString,
  zonedTimeToUtc,
} from "../common/timezone.js";
import { resolveServiceLines, totalDurationMinutes, validateServiceIds } from "./service-lines.js";
import { MAX_SERVICES_PER_BOOKING, MAX_TRAVEL_MINUTES, VISIT_GAP_STEP_MINUTES } from "./booking-rules.js";
import { assertOfferedAt, offeredAt, padded } from "./service-place.js";
import { dayWorkload, fairOrder, type DayWorkload } from "./fair-assignment.js";
import { AvailabilityCacheService } from "./availability-cache.service.js";
import { workingWindows } from "./working-hours.js";
import {
  groupPlannedUnits,
  planVisitAt,
  planVisits,
  type PlannedVisit,
  type PlannerInput,
  type PlannerUnit,
  type ProfessionalSchedule,
} from "./visit-planner.js";

export const SLOT_GRANULARITY_MINUTES = 15;

interface Instant {
  start: Date;
  end: Date;
}

interface Candidate {
  id: string | null;
  name: string | null;
}

export interface AvailabilityInput {
  serviceIds: string[];

  professionalId?: string | null;
  // R150: the branch being booked
  locationId?: string | null;

  date: string;

  excludeAppointmentId?: string;
  // R630: a home visit keeps the salon's travel time free around it
  place?: VisitPlace;
}

export interface ConflictCheckInput {
  professionalId: string | null;
  startAt: Date;
  endAt: Date;

  excludeAppointmentId?: string;
  // R630: travel minutes the booking being checked keeps free around itself
  travelMinutes?: number;
}

/** R200: one link in a visit chain, before a professional is chosen for it. */
export interface VisitUnitSpec {
  durationMinutes: number;
  /** Every service whoever performs this unit must perform. */
  serviceIds: string[];
  /** A fixed professional, or null for any qualified one. */
  professionalId: string | null;
}

export interface VisitPlanInput {
  units: VisitUnitSpec[];
  // R150/R180: only professionals at this branch (or at every branch)
  locationId: string | null;
  date: string;
  // R80: a visit being moved doesn't block itself
  excludeVisitId?: string;
  // R630: at the customer's address: no branch, and travel time kept free.
  // `travelMinutes` overrides the salon's setting (a move keeps its snapshot).
  place?: VisitPlace;
  travelMinutes?: number;
  // R250: the customer's own hold doesn't block their own booking
  excludeHoldId?: string | null;
  /**
   * Moving an existing visit: its fixed professionals may stay even if they've
   * since been deactivated, moved branch or stopped offering the service — the
   * same allowance BookingService makes for an appointment already on their
   * calendar (R120).
   */
  keepExistingPairings?: boolean;
  /** A staff booking in the CMS: not bound by the online rules (R280–R300). */
  staff?: boolean;
}

export interface VisitSlotQuery {
  serviceIds: string[];
  /** Aligned with serviceIds; null = any qualified professional. */
  professionalIds: (string | null)[];
  locationId: string | null;
  date: string;
  /** R250: the asker's own hold, so the time they're holding stays on their list. */
  holdId?: string | null;
  /** R630: omitted = at the business. Part of the cache key, like everything here. */
  place?: VisitPlace;
}

/** One local day to plan on, whatever is being planned. */
interface DayInput {
  date: string;
  place?: VisitPlace;
  travelMinutes?: number;
  excludeVisitId?: string;
  excludeHoldId?: string | null;
  /** A staff booking in the CMS: not bound by the online rules (R280–R300). */
  staff?: boolean;
}

interface DayRules {
  date: string;
  timezone: string;
  noticeMs: number;
  padMinutes: number;
  /** R290: false = past the salon's horizon, nothing is bookable. */
  open: boolean;
  /** The planner input with no units or schedules yet. */
  base: PlannerInput;
}

const unique = <T>(values: Iterable<T>): T[] => [...new Set(values)];

const overlaps = (a: Instant, b: Instant): boolean => a.start < b.end && b.start < a.end;

/** R630: a booking or hold as the time it keeps from others — itself plus its travel. */
const paddedInstant = (row: { startAt: Date; endAt: Date; travelMinutes: number }): Instant => {
  const { start, end } = padded(row.startAt, row.endAt, row.travelMinutes);
  return { start: new Date(start), end: new Date(end) };
};

/** R630: day queries reach this far past the day, so padding across midnight is seen. */
const TRAVEL_REACH_MS = MAX_TRAVEL_MINUTES * 60_000;

function isCovered(start: Date, end: Date, windows: Instant[]): boolean {
  let reach = start.getTime();
  for (const window of [...windows].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    if (window.start.getTime() > reach) break;
    reach = Math.max(reach, window.end.getTime());
    if (reach >= end.getTime()) return true;
  }
  return reach >= end.getTime();
}

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly cache: AvailabilityCacheService,
  ) {}

  async computeSlots(input: AvailabilityInput): Promise<AvailabilitySlot[]> {
    const { tenantId } = this.tenantContext.current;
    const date = this.validateDate(input.date);
    validateServiceIds(input.serviceIds);

    return this.prisma.forTenant(async (tx) => {
      const { timezone, travelBufferMinutes } = await tx.tenant.findUniqueOrThrow({
        where: { id: tenantId },
        select: { timezone: true, travelBufferMinutes: true },
      });
      // R630: a home visit has no branch, and keeps travel time free around it
      const place = input.place ?? "business";
      const pad = place === "customer" ? travelBufferMinutes * 60_000 : 0;

      // R120: a deactivated (or unknown) service yields no availability at all

      const existing = input.excludeAppointmentId
        ? await tx.appointmentService.findMany({
            where: { tenantId, appointmentId: input.excludeAppointmentId },
            select: { serviceId: true, durationMinutes: true, price: true },
          })
        : [];
      const lines = await resolveServiceLines(tx, tenantId, input.serviceIds, existing);
      assertOfferedAt(lines, place, new Set(existing.map((line) => line.serviceId)));
      const durationMinutes = totalDurationMinutes(lines);

      const candidates = await this.resolveCandidates(
        tx,
        tenantId,
        input.serviceIds,
        input.professionalId ?? null,
        place === "customer" ? null : (input.locationId ?? null),
      );
      if (candidates.length === 0) {
        return [];
      }

      const dayStart = zonedTimeToUtc(date, 0, timezone);
      const dayEnd = zonedTimeToUtc(addDaysToDateString(date, 1), 0, timezone);
      const ids = candidates.map((c) => c.id).filter((id): id is string => id !== null);
      const includeUnassigned = candidates.some((c) => c.id === null);

      const scoped = { OR: [...(ids.length > 0 ? [{ professionalId: { in: ids } }] : []), { professionalId: null }] };

      // R630: reach past the day by the longest travel time, so padding across midnight counts
      const reachStart = new Date(dayStart.getTime() - TRAVEL_REACH_MS - pad);
      const reachEnd = new Date(dayEnd.getTime() + TRAVEL_REACH_MS + pad);
      const [businessHours, timeOff, holds, appointments] = await Promise.all([
        tx.businessHours.findMany({ where: { tenantId, dayOfWeek: dayOfWeekForDateString(date), ...scoped } }),
        tx.timeOff.findMany({ where: { tenantId, ...scoped, startAt: { lt: reachEnd }, endAt: { gt: reachStart } } }),
        this.liveHolds(tx, tenantId, ids, reachStart, reachEnd),
        tx.appointment.findMany({
          where: {
            tenantId,
            OR: [
              ...(ids.length > 0 ? [{ professionalId: { in: ids } }] : []),
              ...(includeUnassigned ? [{ professionalId: null }] : []),
            ],
            status: { not: "cancelled" },
            startAt: { lt: reachEnd },
            endAt: { gt: reachStart },
            // R80: an appointment being moved doesn't block itself

            ...(input.excludeAppointmentId ? { id: { not: input.excludeAppointmentId } } : {}),
          },
          select: { professionalId: true, startAt: true, endAt: true, travelMinutes: true },
        }),
      ]);

      const now = new Date();
      const slots: AvailabilitySlot[] = [];

      for (const candidate of candidates) {
        const windows = workingWindows(businessHours, candidate.id);
        const busy: Instant[] = [
          ...timeOff
            .filter((block) => block.professionalId === null || block.professionalId === candidate.id)
            .map((block) => ({ start: block.startAt, end: block.endAt })),
          // R630: each with its own travel time
          ...appointments.filter((appointment) => appointment.professionalId === candidate.id).map(paddedInstant),
          // R250: a customer is finishing a booking here
          ...holds.filter((hold) => hold.professionalId === candidate.id).map(paddedInstant),
        ];

        for (const window of windows) {
          const lastStart = window.endMinutes - durationMinutes;
          for (let minute = window.startMinutes; minute <= lastStart; minute += SLOT_GRANULARITY_MINUTES) {
            const start = zonedTimeToUtc(date, minute, timezone);
            const end = new Date(start.getTime() + durationMinutes * 60_000);
            if (start < now) continue;
            // R630: a home visit's own travel must be free too (only the visit sits in the window)
            const kept = { start: new Date(start.getTime() - pad), end: new Date(end.getTime() + pad) };
            if (busy.some((interval) => overlaps(kept, interval))) continue;
            slots.push({ startAt: start.toISOString(), endAt: end.toISOString(), professionalId: candidate.id });
          }
        }
      }

      return slots.sort((a, b) => a.startAt.localeCompare(b.startAt));
    });
  }

  async findConflictsIn(tx: Prisma.TransactionClient, input: ConflictCheckInput): Promise<BookingConflict[]> {
    const { tenantId } = this.tenantContext.current;
    const { professionalId, startAt, endAt } = input;
    // R630: what this booking keeps free (itself plus its travel), and how far
    // to look for others whose own travel could reach it
    const kept = paddedInstant({ startAt, endAt, travelMinutes: input.travelMinutes ?? 0 });
    const reachStart = new Date(kept.start.getTime() - TRAVEL_REACH_MS);
    const reachEnd = new Date(kept.end.getTime() + TRAVEL_REACH_MS);

    const { timezone } = await tx.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { timezone: true },
    });
    const professional = professionalId
      ? await tx.professional.findUnique({ where: { id: professionalId }, select: { name: true, nameI18n: true } })
      : null;
    const professionalName = professional?.name ?? null;
    // R160: the CMS shows the name in its own language
    const professionalNameI18n = serializeLocalizedText(professional?.nameI18n ?? null);

    const scoped = {
      OR: [...(professionalId ? [{ professionalId }] : []), { professionalId: null }],
    };

    const [timeOff, holdRows, appointmentRows] = await Promise.all([
      tx.timeOff.findMany({ where: { tenantId, ...scoped, startAt: { lt: kept.end }, endAt: { gt: kept.start } } }),
      professionalId ? this.liveHolds(tx, tenantId, [professionalId], reachStart, reachEnd) : Promise.resolve([]),
      tx.appointment.findMany({
        where: {
          tenantId,
          professionalId,
          status: { not: "cancelled" },
          startAt: { lt: reachEnd },
          endAt: { gt: reachStart },
          ...(input.excludeAppointmentId ? { id: { not: input.excludeAppointmentId } } : {}),
        },
        select: { userName: true, startAt: true, endAt: true, travelMinutes: true },
      }),
    ]);
    // R630: a clash counts when either side's travel reaches the other
    const appointments = appointmentRows.filter((row) => overlaps(kept, paddedInstant(row)));
    const holds = holdRows.filter((row) => overlaps(kept, paddedInstant(row)));

    const conflicts: BookingConflict[] = appointments.map((appointment) => ({
      type: "appointment",
      professionalName,
      professionalNameI18n,
      startAt: appointment.startAt.toISOString(),
      endAt: appointment.endAt.toISOString(),
      detail: appointment.userName,
    }));

    // R250: an online customer is finishing a booking for this time
    for (const hold of holds) {
      conflicts.push({
        type: "hold",
        professionalName,
        professionalNameI18n,
        startAt: hold.startAt.toISOString(),
        endAt: hold.endAt.toISOString(),
        detail: null,
      });
    }

    for (const block of timeOff) {
      conflicts.push({
        type: "time_off",
        professionalName: block.professionalId === null ? null : professionalName,
        professionalNameI18n: block.professionalId === null ? null : professionalNameI18n,
        startAt: block.startAt.toISOString(),
        endAt: block.endAt.toISOString(),
        detail: block.reason,
      });
    }

    const localDates = new Set([
      zonedDateString(startAt, timezone),
      zonedDateString(new Date(endAt.getTime() - 1), timezone),
    ]);
    const businessHours = await tx.businessHours.findMany({
      where: { tenantId, ...scoped, dayOfWeek: { in: [...localDates].map(dayOfWeekForDateString) } },
    });

    const openWindows: Instant[] = [];
    for (const date of localDates) {
      for (const window of workingWindows(
        businessHours.filter((row) => row.dayOfWeek === dayOfWeekForDateString(date)),
        professionalId,
      )) {
        openWindows.push({
          start: zonedTimeToUtc(date, window.startMinutes, timezone),
          end: zonedTimeToUtc(date, window.endMinutes, timezone),
        });
      }
    }

    if (!isCovered(startAt, endAt, openWindows)) {
      conflicts.push({
        type: "outside_business_hours",
        professionalName,
        professionalNameI18n,
        startAt: null,
        endAt: null,
        detail: null,
      });
    }

    return conflicts;
  }

  /**
   * R200: every start time on `date` at which the whole visit fits, with the
   * plan behind each. Public booking flow; each service is one unit.
   */
  async computeVisitSlots(query: VisitSlotQuery): Promise<VisitSlot[]> {
    const { tenantId } = this.tenantContext.current;
    validateServiceIds(query.serviceIds);
    if (query.professionalIds.length !== query.serviceIds.length) {
      throw new BadRequestException("professionalIds must have one entry per service");
    }

    // Load-shedding (system_design.md §8); see AvailabilityCacheService. The
    // key is fixed here, before anything is read, and reused to store.
    const cached = await this.cache.lookup(tenantId, query);
    if (cached.slots) return cached.slots;

    return this.prisma.forTenant(async (tx) => {
      // R120: a deactivated (or unknown) service is refused here
      const lines = await resolveServiceLines(tx, tenantId, query.serviceIds);
      // R630: one visit, one place
      const place = query.place ?? "business";
      assertOfferedAt(lines, place);
      const units: VisitUnitSpec[] = lines.map((line, index) => ({
        durationMinutes: line.durationMinutes,
        serviceIds: [line.serviceId],
        professionalId: query.professionalIds[index] ?? null,
      }));
      // The planner's load already read the tenant's notice; reused for the cache.
      const { planner, starts, noticeMs } = await this.loadVisitPlanner(tx, {
        units,
        locationId: place === "customer" ? null : query.locationId,
        date: query.date,
        excludeHoldId: query.holdId ?? null,
        place,
      });
      const slots = AvailabilityService.toVisitSlots(planVisits(planner, starts), units);
      await this.cache.store(cached.key, { noticeMs, slots });
      return slots;
    });
  }

  /** All plans for `input.date`, one per bookable start time. */
  async visitPlansIn(tx: Prisma.TransactionClient, input: VisitPlanInput): Promise<PlannedVisit[]> {
    const { planner, starts } = await this.loadVisitPlanner(tx, input);
    return planVisits(planner, starts);
  }

  /** The plan for a visit starting exactly at `startAt`, or null if it no longer fits. */
  async visitPlanAtIn(
    tx: Prisma.TransactionClient,
    input: VisitPlanInput,
    startAt: Date,
  ): Promise<PlannedVisit | null> {
    const { planner } = await this.loadVisitPlanner(tx, input);
    return planVisitAt(planner, startAt.getTime());
  }

  /**
   * R640: booking by time first — every start on `date` at which at least one
   * bookable service (at the place and branch) can begin, for whoever performs
   * it. The services that fit a chosen start come from `computeStartFit`.
   */
  async computeOpenStarts(query: OpenStartsQuery): Promise<string[]> {
    return this.prisma.forTenant(async (tx) => {
      const day = await this.loadOfferedDay(tx, query, []);
      if (!day) return [];
      const memos = day.offered.map(() => new Set<string>());
      return day.starts
        .filter((start) =>
          day.offered.some((offer, index) =>
            planVisitAt({ ...day.planner, units: [offer.unit] }, start, memos[index]) !== null,
          ),
        )
        .map((start) => new Date(start).toISOString());
    });
  }

  /**
   * R640: at one chosen start, whether the services picked so far still fit,
   * which others could be added after them, and who could do them all alone.
   * Each answer is the same planner the booking itself runs (R200/R220/R630).
   */
  async computeStartFit(query: StartFitQuery): Promise<StartFit> {
    if (query.serviceIds.length > 0) validateServiceIds(query.serviceIds);
    let minutes: number;
    try {
      minutes = parseTimeOfDay(query.time);
    } catch {
      throw new BadRequestException("time must be HH:mm");
    }

    return this.prisma.forTenant(async (tx) => {
      const day = await this.loadOfferedDay(tx, query, query.serviceIds);
      const none: StartFit = { fits: query.serviceIds.length === 0, serviceIds: [], professionalIds: [] };
      if (!day || !day.chosen) return { ...none, fits: false };

      const start = zonedTimeToUtc(day.date, minutes, day.timezone).getTime();
      const chosen = day.chosen;
      const fitsWith = (units: PlannerUnit[]) => planVisitAt({ ...day.planner, units }, start) !== null;

      const fits = chosen.length === 0 || fitsWith(chosen);
      const room = fits && chosen.length < MAX_SERVICES_PER_BOOKING;
      const serviceIds = room
        ? day.offered
            .filter((offer) => !query.serviceIds.includes(offer.serviceId) && fitsWith([...chosen, offer.unit]))
            .map((offer) => offer.serviceId)
        : [];
      // People who perform every picked service — then only those free for all of it at that start
      const allRounders = chosen.length === 0 ? [] : chosen.reduce<string[]>(
        (people, unit) => people.filter((id) => unit.candidates.includes(id)),
        chosen[0]?.candidates ?? [],
      );
      const professionalIds = fits
        ? allRounders.filter((id) => fitsWith(chosen.map((unit) => ({ ...unit, candidates: [id] }))))
        : [];
      return { fits, serviceIds, professionalIds };
    });
  }

  /**
   * R640: one day loaded for every service bookable online at the place (R630)
   * and branch (R150): each as a one-service planner unit, plus the services
   * already picked, in order (null when one of them can't be booked here).
   * Null when the day is past the salon's horizon (R290) or nothing is bookable.
   */
  private async loadOfferedDay(
    tx: Prisma.TransactionClient,
    query: { date: string; locationId?: string | null; place?: VisitPlace; holdId?: string | null },
    chosenIds: readonly string[],
  ): Promise<{
    date: string;
    timezone: string;
    planner: PlannerInput;
    starts: number[];
    offered: { serviceId: string; unit: PlannerUnit }[];
    chosen: PlannerUnit[] | null;
  } | null> {
    const { tenantId } = this.tenantContext.current;
    const place = query.place ?? "business";
    const input: DayInput = { date: query.date, place, excludeHoldId: query.holdId ?? null };
    const rules = await this.dayRules(tx, input);
    if (!rules.open) return null;

    // R120: active services only; R630: offered at this place
    const services = (
      await tx.service.findMany({
        where: { tenantId, isActive: true },
        select: { id: true, durationMinutes: true, place: true },
        orderBy: [{ position: "asc" }, { name: "asc" }],
      })
    ).filter((service) => offeredAt(service.place, place));
    const byId = new Map(services.map((service) => [service.id, service]));
    if (chosenIds.some((id) => !byId.has(id))) {
      throw new BadRequestException("a picked service isn't bookable here");
    }

    // One unit per offered service, then the picked ones: one candidates query for all
    const units: VisitUnitSpec[] = [...services.map((service) => service.id), ...chosenIds].map((id) => ({
      durationMinutes: byId.get(id)?.durationMinutes ?? 0,
      serviceIds: [id],
      professionalId: null,
    }));
    const candidates = await this.visitCandidates(tx, tenantId, {
      units,
      locationId: place === "customer" ? null : (query.locationId ?? null),
      date: query.date,
    });
    const ids = unique(candidates.flat());
    if (ids.length === 0) return null;

    const day = await this.daySchedules(tx, rules, input, ids);
    const toUnit = (index: number): PlannerUnit => ({
      durationMinutes: units[index]?.durationMinutes ?? 0,
      // R450: the same fair order the booking uses
      candidates: fairOrder(candidates[index] ?? [], day.loads, rules.date),
    });
    const offered = services
      .map((service, index) => ({ serviceId: service.id, unit: toUnit(index) }))
      // R240: nobody performs it here — never offered
      .filter((offer) => offer.unit.candidates.length > 0);
    const chosen = chosenIds.map((_, index) => toUnit(services.length + index));
    return {
      date: rules.date,
      timezone: rules.timezone,
      planner: { ...rules.base, schedules: day.schedules },
      starts: day.starts,
      offered,
      chosen: chosen.some((unit) => unit.candidates.length === 0) ? null : chosen,
    };
  }

  /**
   * "Anyone available" on a staff booking in the CMS: the qualified
   * professional free for the whole booking at `time`, chosen as R450 chooses
   * for customers (least of their day booked first). Null when nobody is —
   * staff then pick someone, and may book over a clash (R60). The booking is
   * one appointment, so one person does all its services. Staff aren't bound
   * by the online rules (R280–R300).
   */
  async pickProfessionalAt(input: {
    serviceIds: string[];
    locationId: string | null;
    date: string;
    time: string;
    place?: VisitPlace;
  }): Promise<string | null> {
    return this.prisma.forTenant((tx) => this.pickProfessionalAtIn(tx, input));
  }

  /** As pickProfessionalAt, inside the caller's transaction (R650: it sees the rows imported before it). */
  async pickProfessionalAtIn(
    tx: Prisma.TransactionClient,
    input: { serviceIds: string[]; locationId: string | null; date: string; time: string; place?: VisitPlace },
  ): Promise<string | null> {
    validateServiceIds(input.serviceIds);
    let minutes: number;
    try {
      minutes = parseTimeOfDay(input.time);
    } catch {
      throw new BadRequestException("time must be HH:mm");
    }
    const { tenantId } = this.tenantContext.current;
    const place = input.place ?? "business";

    const lines = await resolveServiceLines(tx, tenantId, input.serviceIds);
    assertOfferedAt(lines, place);
    const { planner, timezone } = await this.loadVisitPlanner(tx, {
      units: [{ durationMinutes: totalDurationMinutes(lines), serviceIds: input.serviceIds, professionalId: null }],
      locationId: place === "customer" ? null : input.locationId,
      date: input.date,
      place,
      staff: true,
    });
    const plan = planVisitAt(planner, zonedTimeToUtc(input.date, minutes, timezone).getTime());
    return plan?.units[0]?.professionalId ?? null;
  }

  /** Wire shape: units merged into the appointments they'll become (R200). */
  static toVisitSlots(plans: readonly PlannedVisit[], units: readonly VisitUnitSpec[]): VisitSlot[] {
    return plans.map((plan) => ({
      startAt: new Date(plan.start).toISOString(),
      endAt: new Date(plan.end).toISOString(),
      segments: groupPlannedUnits(plan.units).map((group) => ({
        serviceIds: group.unitIndexes.flatMap((index) => units[index]?.serviceIds ?? []),
        professionalId: group.professionalId,
        startAt: new Date(group.start).toISOString(),
        endAt: new Date(group.end).toISOString(),
      })),
    }));
  }

  /**
   * Loads one local day into the pure planner's input: who may perform each
   * unit, and each of those professionals' windows and commitments.
   */
  private async loadVisitPlanner(
    tx: Prisma.TransactionClient,
    input: VisitPlanInput,
  ): Promise<{ planner: PlannerInput; starts: number[]; noticeMs: number; timezone: string }> {
    const { tenantId } = this.tenantContext.current;
    const rules = await this.dayRules(tx, input);
    const timezone = rules.timezone;
    if (!rules.open) {
      return { planner: rules.base, starts: [], noticeMs: rules.noticeMs, timezone };
    }

    const candidates = await this.visitCandidates(tx, tenantId, input);
    // R240: a unit nobody can perform means the visit can't be planned at all.
    if (candidates.some((list) => list.length === 0)) {
      return { planner: rules.base, starts: [], noticeMs: rules.noticeMs, timezone };
    }

    const day = await this.daySchedules(tx, rules, input, unique(candidates.flat()));
    return {
      planner: {
        ...rules.base,
        // R450: "any professional" goes to the least-booked first. A unit with a
        // chosen professional has one candidate, so this only orders real choices.
        units: input.units.map((unit, index) => ({
          durationMinutes: unit.durationMinutes,
          candidates: fairOrder(candidates[index] ?? [], day.loads, rules.date),
        })),
        schedules: day.schedules,
      },
      starts: day.starts,
      noticeMs: rules.noticeMs,
      timezone,
    };
  }

  /** The salon's rules for one local day — before anyone's schedule is read. */
  private async dayRules(tx: Prisma.TransactionClient, input: DayInput): Promise<DayRules> {
    const { tenantId } = this.tenantContext.current;
    const date = this.validateDate(input.date);

    const { timezone, maxVisitGapMinutes, minBookingNoticeMinutes, maxBookingAdvanceDays, travelBufferMinutes } =
      await tx.tenant.findUniqueOrThrow({
        where: { id: tenantId },
        select: {
          timezone: true,
          maxVisitGapMinutes: true,
          minBookingNoticeMinutes: true,
          maxBookingAdvanceDays: true,
          travelBufferMinutes: true,
        },
      });
    // R630: a home visit keeps travel free around it — the salon's setting, or
    // the snapshot of a booking being moved
    const padMinutes = input.place === "customer" ? (input.travelMinutes ?? travelBufferMinutes) : 0;

    // Staff in the CMS are bound by none of R280–R300
    const noticeMs = input.staff ? 0 : minBookingNoticeMinutes * 60_000;
    // R290: nothing on a day past the salon's horizon (counted from today on its clock)
    const lastBookableDate = addDaysToDateString(zonedDateString(new Date(), timezone), maxBookingAdvanceDays);
    return {
      date,
      timezone,
      noticeMs,
      padMinutes,
      open: input.staff === true || date <= lastBookableDate,
      base: {
        units: [],
        schedules: new Map(),
        maxGapMinutes: maxVisitGapMinutes,
        gapStepMinutes: VISIT_GAP_STEP_MINUTES,
        // R280: nothing starts sooner than the salon's notice
        notBefore: Date.now() + noticeMs,
        padMinutes,
      },
    };
  }

  /** These professionals' open hours and commitments on the day, and the day's candidate start times. */
  private async daySchedules(
    tx: Prisma.TransactionClient,
    rules: DayRules,
    input: DayInput,
    ids: string[],
  ): Promise<{ schedules: Map<string, ProfessionalSchedule>; loads: Map<string, DayWorkload>; starts: number[] }> {
    const { tenantId } = this.tenantContext.current;
    const { date, timezone, padMinutes } = rules;
    const dayStart = zonedTimeToUtc(date, 0, timezone);
    const dayEnd = zonedTimeToUtc(addDaysToDateString(date, 1), 0, timezone);
    const scoped = { OR: [{ professionalId: { in: ids } }, { professionalId: null }] };

    // R630: reach past the day by the longest travel time, so padding across midnight counts
    const reachStart = new Date(dayStart.getTime() - TRAVEL_REACH_MS - padMinutes * 60_000);
    const reachEnd = new Date(dayEnd.getTime() + TRAVEL_REACH_MS + padMinutes * 60_000);
    const [businessHours, timeOff, holds, appointments] = await Promise.all([
      tx.businessHours.findMany({ where: { tenantId, dayOfWeek: dayOfWeekForDateString(date), ...scoped } }),
      tx.timeOff.findMany({ where: { tenantId, ...scoped, startAt: { lt: reachEnd }, endAt: { gt: reachStart } } }),
      this.liveHolds(tx, tenantId, ids, reachStart, reachEnd, input.excludeHoldId ?? null),
      tx.appointment.findMany({
        where: {
          tenantId,
          professionalId: { in: ids },
          status: { not: "cancelled" },
          startAt: { lt: reachEnd },
          endAt: { gt: reachStart },
          // An explicit OR: `visitId: { not: X }` alone would also drop every
          // row whose visit_id is NULL (SQL's <> never matches NULL), i.e.
          // every staff booking — which must still block the slot.
          ...(input.excludeVisitId ? { OR: [{ visitId: null }, { visitId: { not: input.excludeVisitId } }] } : {}),
        },
        select: { professionalId: true, startAt: true, endAt: true, travelMinutes: true },
      }),
    ]);

    const schedules = new Map<string, ProfessionalSchedule>();
    const loads = new Map<string, DayWorkload>();
    for (const id of ids) {
      const windows = workingWindows(businessHours, id).map((window) => ({
        start: zonedTimeToUtc(date, window.startMinutes, timezone).getTime(),
        end: zonedTimeToUtc(date, window.endMinutes, timezone).getTime(),
      }));
      const away = timeOff
        .filter((block) => block.professionalId === null || block.professionalId === id)
        .map((block) => ({ start: block.startAt.getTime(), end: block.endAt.getTime() }));
      // R630: each with its own travel time — also what R450 counts as a busy day
      const booked = [
        ...appointments
          .filter((appointment) => appointment.professionalId === id)
          .map((appointment) => padded(appointment.startAt, appointment.endAt, appointment.travelMinutes)),
        // R250: another customer is finishing a booking here
        ...holds.filter((hold) => hold.professionalId === id).map((hold) => padded(hold.startAt, hold.endAt, hold.travelMinutes)),
      ];
      schedules.set(id, { windows, busy: [...away, ...booked] });
      // R450: how full their day already is, for the fair order below
      loads.set(id, dayWorkload({ day: { start: dayStart.getTime(), end: dayEnd.getTime() }, windows, timeOff: away, booked }));
    }

    const starts: number[] = [];
    for (let minute = 0; minute < 24 * 60; minute += SLOT_GRANULARITY_MINUTES) {
      starts.push(zonedTimeToUtc(date, minute, timezone).getTime());
    }
    return { schedules, loads, starts };
  }

  /** For each unit, the professionals allowed to perform it (by name; `fairOrder` decides the real order, R450). */
  private async visitCandidates(
    tx: Prisma.TransactionClient,
    tenantId: string,
    input: VisitPlanInput,
  ): Promise<string[][]> {
    const serviceIds = unique(input.units.flatMap((unit) => unit.serviceIds));
    const fixed = new Set(input.units.map((unit) => unit.professionalId).filter((id): id is string => id !== null));

    const assignments = await tx.serviceProfessional.findMany({
      where: { tenantId, serviceId: { in: serviceIds } },
      select: { professionalId: true, serviceId: true },
    });
    const performs = new Map<string, Set<string>>();
    for (const assignment of assignments) {
      const set = performs.get(assignment.professionalId) ?? new Set<string>();
      set.add(assignment.serviceId);
      performs.set(assignment.professionalId, set);
    }

    const professionals = await tx.professional.findMany({
      where: { tenantId, id: { in: unique([...performs.keys(), ...fixed]) } },
      select: { id: true, isActive: true, locationId: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });

    return input.units.map((unit) => {
      const kept = (id: string) => input.keepExistingPairings === true && fixed.has(id);
      return professionals
        .filter((professional) => unit.professionalId === null || professional.id === unit.professionalId)
        .filter((professional) => professional.isActive || kept(professional.id))
        .filter(
          (professional) =>
            // R180: null = works at every location
            input.locationId === null ||
            professional.locationId === null ||
            professional.locationId === input.locationId ||
            kept(professional.id),
        )
        .filter(
          (professional) =>
            kept(professional.id) || unit.serviceIds.every((id) => performs.get(professional.id)?.has(id) === true),
        )
        .map((professional) => professional.id);
    });
  }

  /**
   * R250: unexpired holds on these professionals overlapping [from, to). Expired
   * rows are filtered here rather than trusted to have been deleted.
   */
  private liveHolds(
    tx: Prisma.TransactionClient,
    tenantId: string,
    professionalIds: string[],
    from: Date,
    to: Date,
    excludeHoldId: string | null = null,
  ): Promise<{ professionalId: string; startAt: Date; endAt: Date; travelMinutes: number }[]> {
    if (professionalIds.length === 0) {
      return Promise.resolve([]);
    }
    return tx.slotHold.findMany({
      where: {
        tenantId,
        professionalId: { in: professionalIds },
        expiresAt: { gt: new Date() },
        startAt: { lt: to },
        endAt: { gt: from },
        ...(excludeHoldId ? { holdId: { not: excludeHoldId } } : {}),
      },
      select: { professionalId: true, startAt: true, endAt: true, travelMinutes: true },
    });
  }

  private validateDate(date: string): string {
    try {
      parseDateOnly(date);
    } catch {
      throw new BadRequestException("date must be a YYYY-MM-DD calendar date");
    }
    return date;
  }

  private async resolveCandidates(
    tx: Prisma.TransactionClient,
    tenantId: string,
    serviceIds: string[],
    professionalId: string | null,
    locationId: string | null,
  ): Promise<Candidate[]> {
    const assignments = await tx.serviceProfessional.findMany({
      where: { tenantId, serviceId: { in: serviceIds }, ...(professionalId ? { professionalId } : {}) },
      select: { professionalId: true, serviceId: true },
    });

    const serviceCount = new Map<string, Set<string>>();
    for (const assignment of assignments) {
      const services = serviceCount.get(assignment.professionalId) ?? new Set<string>();
      services.add(assignment.serviceId);
      serviceCount.set(assignment.professionalId, services);
    }
    const qualifiedIds = [...serviceCount.entries()]
      .filter(([, services]) => services.size === new Set(serviceIds).size)
      .map(([id]) => id);

    if (qualifiedIds.length === 0) {
      return professionalId ? [] : [{ id: null, name: null }];
    }

    const professionals = await tx.professional.findMany({
      where: {
        tenantId,
        id: { in: qualifiedIds },
        isActive: true,
        // R180: an OR, not an `in` — SQL's IN never matches NULL

        ...(locationId ? { OR: [{ locationId }, { locationId: null }] } : {}),
      },
      select: { id: true, name: true },
    });
    return professionals.map((p) => ({ id: p.id, name: p.name }));
  }
}
