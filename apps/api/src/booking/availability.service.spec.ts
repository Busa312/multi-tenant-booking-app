import { BadRequestException } from "@nestjs/common";
import { Prisma } from "../../generated/prisma/index.js";
import { AvailabilityService } from "./availability.service.js";
import type { AvailabilityCacheService } from "./availability-cache.service.js";
import type { PrismaService } from "../prisma/prisma.service.js";
import type { TenantContextService } from "../tenant/tenant-context.service.js";

const TENANT_ID = "11111111-1111-1111-1111-111111111111";

const TZ = "Asia/Tbilisi";
const WEDNESDAY = "2026-08-05";

const timeOfDay = (hhmm: string) => new Date(`1970-01-01T${hhmm}:00.000Z`);

interface Overrides {
  timezone?: string;
  services?: { id: string; durationMinutes: number; isActive?: boolean; place?: string }[];

  existingLines?: { serviceId: string; durationMinutes: number; price: Prisma.Decimal }[];
  assignments?: { professionalId: string; serviceId: string }[];
  professionals?: { id: string; name: string }[];
  businessHours?: { professionalId: string | null; dayOfWeek: number; startTime: Date; endTime: Date }[];
  timeOff?: { professionalId: string | null; startAt: Date; endAt: Date; reason: string | null }[];
  appointments?: { professionalId: string | null; startAt: Date; endAt: Date; userName?: string; travelMinutes?: number }[];
  /** R250: live holds (the stub doesn't filter — pass only the ones the query would return) */
  holds?: { professionalId: string; startAt: Date; endAt: Date }[];
  /** R280/R290 */
  noticeMinutes?: number;
  advanceDays?: number;
  /** What the availability cache answers (null = miss). */
  cached?: unknown[] | null;
  /** R630 */
  travelBufferMinutes?: number;
}

const setup = (overrides: Overrides = {}) => {
  const tx = {
    tenant: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        timezone: overrides.timezone ?? TZ,
        maxVisitGapMinutes: 0,
        minBookingNoticeMinutes: overrides.noticeMinutes ?? 0,
        maxBookingAdvanceDays: overrides.advanceDays ?? 365,
        travelBufferMinutes: overrides.travelBufferMinutes ?? 30,
      }),
    },
    service: {
      findMany: jest.fn().mockResolvedValue(
        (overrides.services ?? [{ id: "s1", durationMinutes: 30 }]).map((s) => ({
          name: s.id,
          price: new Prisma.Decimal("10.00"),
          isActive: true,
          ...s,
        })),
      ),
    },
    appointmentService: { findMany: jest.fn().mockResolvedValue(overrides.existingLines ?? []) },
    serviceProfessional: {
      findMany: jest.fn().mockResolvedValue(overrides.assignments ?? [{ professionalId: "p1", serviceId: "s1" }]),
    },
    professional: {
      findMany: jest.fn().mockResolvedValue(overrides.professionals ?? [{ id: "p1", name: "Levan" }]),
      findUnique: jest.fn().mockResolvedValue({ name: "Levan" }),
    },
    businessHours: {
      findMany: jest
        .fn()
        .mockResolvedValue(
          overrides.businessHours ?? [
            { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("12:00") },
          ],
        ),
    },
    timeOff: { findMany: jest.fn().mockResolvedValue(overrides.timeOff ?? []) },
    appointment: { findMany: jest.fn().mockResolvedValue(overrides.appointments ?? []) },
    slotHold: { findMany: jest.fn().mockResolvedValue(overrides.holds ?? []) },
  };

  const prisma = {
    forTenant: jest.fn((fn: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
      fn(tx as unknown as Prisma.TransactionClient),
    ),
  } as unknown as PrismaService;
  const tenantContext = { current: { tenantId: TENANT_ID } } as unknown as TenantContextService;

  const cache = {
    lookup: jest.fn().mockResolvedValue({ key: "avail-key", slots: overrides.cached ?? null }),
    store: jest.fn().mockResolvedValue(undefined),
  };

  return {
    service: new AvailabilityService(prisma, tenantContext, cache as unknown as AvailabilityCacheService),
    tx,
    prisma,
    cache,
  };
};

const startTimes = (slots: { startAt: string }[]) => slots.map((slot) => slot.startAt);

describe("AvailabilityService.computeSlots", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date("2026-08-05T00:00:00.000Z"));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("input validation", () => {
    it("rejects a date that isn't YYYY-MM-DD before opening a transaction", async () => {
      const { service, prisma } = setup();

      await expect(service.computeSlots({ serviceIds: ["s1"], date: "05/08/2026" })).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.forTenant).not.toHaveBeenCalled();
    });

    it("rejects a request with no services", async () => {
      const { service } = setup();

      await expect(service.computeSlots({ serviceIds: [], date: WEDNESDAY })).rejects.toThrow(
        "at least one serviceId is required",
      );
    });

    // R120: a deactivated or unknown service yields no availability at all

    it("rejects an unknown service", async () => {
      const { service } = setup({ services: [{ id: "s1", durationMinutes: 30 }] });

      await expect(service.computeSlots({ serviceIds: ["s1", "gone"], date: WEDNESDAY })).rejects.toThrow(
        "Service not found",
      );
    });

    it("rejects a deactivated service", async () => {
      const { service } = setup({ services: [{ id: "s1", durationMinutes: 30, isActive: false }] });

      await expect(service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY })).rejects.toThrow(
        "is deactivated and can't take new bookings",
      );
    });

    it("scopes the service lookup to the tenant", async () => {
      const { service, tx } = setup();
      await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(tx.service.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ tenantId: TENANT_ID }) }),
      );
    });

    it("rejects the same service listed twice", async () => {
      const { service } = setup();

      await expect(service.computeSlots({ serviceIds: ["s1", "s1"], date: WEDNESDAY })).rejects.toThrow(
        "a service can only be booked once per appointment",
      );
    });
  });

  describe("slot generation", () => {
    it("walks a business-hours window on the 15-minute grid", async () => {
      const { service } = setup();

      const slots = await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(startTimes(slots)).toEqual([
        "2026-08-05T05:00:00.000Z",
        "2026-08-05T05:15:00.000Z",
        "2026-08-05T05:30:00.000Z",
        "2026-08-05T05:45:00.000Z",
        "2026-08-05T06:00:00.000Z",
        "2026-08-05T06:15:00.000Z",
        "2026-08-05T06:30:00.000Z",
        "2026-08-05T06:45:00.000Z",
        "2026-08-05T07:00:00.000Z",
        "2026-08-05T07:15:00.000Z",
        "2026-08-05T07:30:00.000Z",
      ]);
      expect(slots[0]).toEqual({
        startAt: "2026-08-05T05:00:00.000Z",
        endAt: "2026-08-05T05:30:00.000Z",
        professionalId: "p1",
      });
    });

    it("requires the whole service to fit before the window closes", async () => {
      const { service } = setup({ services: [{ id: "s1", durationMinutes: 45 }] });

      const slots = await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(slots).toHaveLength(10);
      expect(slots.at(-1)).toMatchObject({
        startAt: "2026-08-05T07:15:00.000Z",
        endAt: "2026-08-05T08:00:00.000Z",
      });
    });

    it("sums the duration of a multi-service booking", async () => {
      const { service } = setup({
        services: [
          { id: "s1", durationMinutes: 30 },
          { id: "s2", durationMinutes: 45 },
        ],
        assignments: [
          { professionalId: "p1", serviceId: "s1" },
          { professionalId: "p1", serviceId: "s2" },
        ],
      });

      const slots = await service.computeSlots({ serviceIds: ["s1", "s2"], date: WEDNESDAY });

      expect(slots.at(-1)).toMatchObject({
        startAt: "2026-08-05T06:45:00.000Z",
        endAt: "2026-08-05T08:00:00.000Z",
      });
    });

    it("offers nothing when the service is longer than the working day", async () => {
      const { service } = setup({ services: [{ id: "s1", durationMinutes: 240 }] });

      expect(await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY })).toEqual([]);
    });

    it("covers each window of a split shift", async () => {
      const { service } = setup({
        businessHours: [
          { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("10:00") },
          { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("14:00"), endTime: timeOfDay("15:00") },
        ],
      });

      const slots = await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(startTimes(slots)).toEqual([
        "2026-08-05T05:00:00.000Z",
        "2026-08-05T05:15:00.000Z",
        "2026-08-05T05:30:00.000Z",
        "2026-08-05T10:00:00.000Z",
        "2026-08-05T10:15:00.000Z",
        "2026-08-05T10:30:00.000Z",
      ]);
    });

    it("ignores a window that ends at or before it starts", async () => {
      const { service } = setup({
        businessHours: [
          { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("17:00"), endTime: timeOfDay("09:00") },
          { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("09:00") },
        ],
      });

      expect(await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY })).toEqual([]);
    });

    it("asks only for the requested weekday's hours", async () => {
      const { service, tx } = setup();
      await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(tx.businessHours.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ dayOfWeek: 3 }) }),
      );
    });

    // R130: nothing in the past is ever offered
    it("drops slots that have already started", async () => {
      jest.setSystemTime(new Date("2026-08-05T06:00:00.000Z"));
      const { service } = setup();

      const slots = await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(startTimes(slots)).toEqual([
        "2026-08-05T06:00:00.000Z",
        "2026-08-05T06:15:00.000Z",
        "2026-08-05T06:30:00.000Z",
        "2026-08-05T06:45:00.000Z",
        "2026-08-05T07:00:00.000Z",
        "2026-08-05T07:15:00.000Z",
        "2026-08-05T07:30:00.000Z",
      ]);
    });

    it("offers nothing for a day that has already ended", async () => {
      jest.setSystemTime(new Date("2026-08-06T00:00:00.000Z"));
      const { service } = setup();

      expect(await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY })).toEqual([]);
    });
  });

  describe("candidate resolution", () => {
    // R140: an explicitly requested professional must actually perform the service
    it("offers nothing for a professional who doesn't perform the service", async () => {
      const { service, tx } = setup({ assignments: [] });

      expect(await service.computeSlots({ serviceIds: ["s1"], professionalId: "p9", date: WEDNESDAY })).toEqual([]);
      expect(tx.businessHours.findMany).not.toHaveBeenCalled();
    });

    it("offers nothing for a professional who performs only part of a multi-service request", async () => {
      const { service } = setup({
        services: [
          { id: "s1", durationMinutes: 30 },
          { id: "s2", durationMinutes: 30 },
        ],
        assignments: [{ professionalId: "p1", serviceId: "s1" }],
      });

      expect(
        await service.computeSlots({ serviceIds: ["s1", "s2"], professionalId: "p1", date: WEDNESDAY }),
      ).toEqual([]);
    });

    // R120: a deactivated professional has no calendar to offer
    it("offers nothing when every qualified professional is deactivated", async () => {
      const { service } = setup({ professionals: [] });

      expect(await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY })).toEqual([]);
    });

    it("falls back to the tenant-wide 'any available' calendar when nobody is assigned", async () => {
      const { service } = setup({ assignments: [] });

      const slots = await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(slots).toHaveLength(11);
      expect(slots.every((slot) => slot.professionalId === null)).toBe(true);
    });

    it("returns one entry per (time, professional) and sorts by start time", async () => {
      const { service } = setup({
        assignments: [
          { professionalId: "p1", serviceId: "s1" },
          { professionalId: "p2", serviceId: "s1" },
        ],
        professionals: [
          { id: "p1", name: "Levan" },
          { id: "p2", name: "Nino" },
        ],
        businessHours: [
          { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("09:30") },
        ],
      });

      const slots = await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(slots).toEqual([
        { startAt: "2026-08-05T05:00:00.000Z", endAt: "2026-08-05T05:30:00.000Z", professionalId: "p1" },
        { startAt: "2026-08-05T05:00:00.000Z", endAt: "2026-08-05T05:30:00.000Z", professionalId: "p2" },
      ]);
    });

    it("scopes the assignment lookup to one professional when asked", async () => {
      const { service, tx } = setup();
      await service.computeSlots({ serviceIds: ["s1"], professionalId: "p1", date: WEDNESDAY });

      expect(tx.serviceProfessional.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ professionalId: "p1" }) }),
      );
    });
  });

  // R180: the rule these pin is that picking a branch changes

  describe("location scoping", () => {
    it("narrows candidates to the branch, keeping professionals based at every location", async () => {
      const { service, tx } = setup();

      await service.computeSlots({ serviceIds: ["s1"], locationId: "loc-a", date: WEDNESDAY });

      expect(tx.professional.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: [{ locationId: "loc-a" }, { locationId: null }],
          }),
        }),
      );
    });

    it("applies no location filter when the customer hasn't picked a branch", async () => {
      const { service, tx } = setup();

      await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      const where = tx.professional.findMany.mock.calls[0]?.[0]?.where as Record<string, unknown>;

      expect(where).not.toHaveProperty("OR");
    });

    it("offers nothing when nobody at the chosen branch performs the services", async () => {
      const { service } = setup({ professionals: [] });

      expect(await service.computeSlots({ serviceIds: ["s1"], locationId: "loc-b", date: WEDNESDAY })).toEqual([]);
    });

    it("still offers the tenant-wide calendar at a branch when nobody is assigned at all", async () => {
      const { service } = setup({ assignments: [] });

      const slots = await service.computeSlots({ serviceIds: ["s1"], locationId: "loc-a", date: WEDNESDAY });

      expect(slots).toHaveLength(11);
      expect(slots.every((slot) => slot.professionalId === null)).toBe(true);
    });
  });

  describe("business hours precedence", () => {
    it("uses a professional's own hours instead of the tenant-wide ones", async () => {
      const { service } = setup({
        businessHours: [
          { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("17:00") },
          { professionalId: "p1", dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("10:00") },
        ],
      });

      const slots = await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(startTimes(slots)).toEqual([
        "2026-08-05T05:00:00.000Z",
        "2026-08-05T05:15:00.000Z",
        "2026-08-05T05:30:00.000Z",
      ]);
    });

    it("falls back to the tenant-wide hours for a professional with none of their own", async () => {
      const { service } = setup({
        businessHours: [
          { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("10:00") },
          { professionalId: "p2", dayOfWeek: 3, startTime: timeOfDay("14:00"), endTime: timeOfDay("18:00") },
        ],
      });

      const slots = await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(startTimes(slots)).toEqual([
        "2026-08-05T05:00:00.000Z",
        "2026-08-05T05:15:00.000Z",
        "2026-08-05T05:30:00.000Z",
      ]);
    });

    it("offers nothing on a day with no hours at all", async () => {
      const { service } = setup({ businessHours: [] });

      expect(await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY })).toEqual([]);
    });
  });

  describe("busy time", () => {
    it("removes slots overlapping the professional's time off", async () => {
      const { service } = setup({
        timeOff: [
          {
            professionalId: "p1",
            startAt: new Date("2026-08-05T06:00:00.000Z"),
            endAt: new Date("2026-08-05T07:00:00.000Z"),
            reason: "dentist",
          },
        ],
      });

      const slots = await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(startTimes(slots)).toEqual([
        "2026-08-05T05:00:00.000Z",
        "2026-08-05T05:15:00.000Z",
        "2026-08-05T05:30:00.000Z",
        "2026-08-05T07:00:00.000Z",
        "2026-08-05T07:15:00.000Z",
        "2026-08-05T07:30:00.000Z",
      ]);
    });

    it("applies tenant-wide time off to every professional", async () => {
      const { service } = setup({
        timeOff: [
          {
            professionalId: null,
            startAt: new Date("2026-08-05T00:00:00.000Z"),
            endAt: new Date("2026-08-06T00:00:00.000Z"),
            reason: "public holiday",
          },
        ],
      });

      expect(await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY })).toEqual([]);
    });

    it("ignores another professional's time off", async () => {
      const { service } = setup({
        timeOff: [
          {
            professionalId: "p2",
            startAt: new Date("2026-08-05T05:00:00.000Z"),
            endAt: new Date("2026-08-05T08:00:00.000Z"),
            reason: null,
          },
        ],
      });

      expect(await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY })).toHaveLength(11);
    });

    it("removes slots overlapping an existing appointment", async () => {
      const { service } = setup({
        appointments: [
          {
            professionalId: "p1",
            startAt: new Date("2026-08-05T05:00:00.000Z"),
            endAt: new Date("2026-08-05T05:30:00.000Z"),
          },
        ],
      });

      const slots = await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(startTimes(slots)).not.toContain("2026-08-05T05:00:00.000Z");
      expect(startTimes(slots)).toContain("2026-08-05T05:30:00.000Z");
      expect(slots).toHaveLength(9);
    });

    // R250
    it("removes slots overlapping another customer's live hold", async () => {
      const { service } = setup({
        holds: [
          { professionalId: "p1", startAt: new Date("2026-08-05T05:00:00.000Z"), endAt: new Date("2026-08-05T05:30:00.000Z") },
        ],
      });

      const slots = await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(startTimes(slots)).not.toContain("2026-08-05T05:00:00.000Z");
      expect(startTimes(slots)).toContain("2026-08-05T05:30:00.000Z");
    });

    // R250
    it("asks only for unexpired holds", async () => {
      const { service, tx } = setup();

      await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(tx.slotHold.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tenantId: TENANT_ID, expiresAt: { gt: new Date("2026-08-05T00:00:00.000Z") } }),
        }),
      );
    });

    it("leaves a slot open when an appointment merely abuts it", async () => {
      const { service } = setup({
        appointments: [
          {
            professionalId: "p1",
            startAt: new Date("2026-08-05T04:30:00.000Z"),
            endAt: new Date("2026-08-05T05:00:00.000Z"),
          },
        ],
      });

      expect(startTimes(await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY }))).toContain(
        "2026-08-05T05:00:00.000Z",
      );
    });

    it("ignores another professional's appointment", async () => {
      const { service } = setup({
        appointments: [
          {
            professionalId: "p2",
            startAt: new Date("2026-08-05T05:00:00.000Z"),
            endAt: new Date("2026-08-05T08:00:00.000Z"),
          },
        ],
      });

      expect(await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY })).toHaveLength(11);
    });

    // R90: cancelling frees the slot again
    it("excludes cancelled appointments from the occupancy query", async () => {
      const { service, tx } = setup();
      await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(tx.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ status: { not: "cancelled" } }) }),
      );
    });

    // R80: the reschedule picker must offer the times the appointment

    it("excludes the appointment being moved from the occupancy set", async () => {
      const { service, tx } = setup();

      await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY, excludeAppointmentId: "a1" });

      expect(tx.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ id: { not: "a1" } }) }),
      );
    });

    it("does not filter by id when nothing is being moved", async () => {
      const { service, tx } = setup();

      await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      expect(tx.appointment.findMany.mock.calls[0]?.[0]?.where).not.toHaveProperty("id");
    });

    it("measures a re-timed appointment by its booked duration, not the service's current one", async () => {
      const { service } = setup({
        services: [{ id: "s1", durationMinutes: 90 }],
        existingLines: [{ serviceId: "s1", durationMinutes: 30, price: new Prisma.Decimal("45.00") }],
      });

      const slots = await service.computeSlots({
        serviceIds: ["s1"],
        date: WEDNESDAY,
        excludeAppointmentId: "a1",
      });

      expect(slots).toHaveLength(11);
      expect(slots[0]?.endAt).toBe("2026-08-05T05:30:00.000Z");
    });

    it("still offers slots for a re-timed appointment whose service was deactivated", async () => {
      const { service } = setup({
        services: [{ id: "s1", durationMinutes: 30, isActive: false }],
        existingLines: [{ serviceId: "s1", durationMinutes: 30, price: new Prisma.Decimal("45.00") }],
      });

      const slots = await service.computeSlots({
        serviceIds: ["s1"],
        date: WEDNESDAY,
        excludeAppointmentId: "a1",
      });

      expect(slots).toHaveLength(11);
    });

    // R630: widened by the longest travel time, so a home visit's padding across midnight is seen
    it("queries the requested local day's window, reaching out by the longest travel time", async () => {
      const { service, tx } = setup();
      await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY });

      const where = tx.appointment.findMany.mock.calls[0]?.[0]?.where;

      expect(where.startAt.lt.toISOString()).toBe("2026-08-05T21:30:00.000Z");
      expect(where.endAt.gt.toISOString()).toBe("2026-08-04T18:30:00.000Z");
    });
  });

  describe("daylight saving", () => {
    it("keeps a window at its local wall-clock time across a spring-forward day", async () => {
      jest.setSystemTime(new Date("2026-03-08T00:00:00.000Z"));
      const { service } = setup({
        timezone: "America/New_York",
        businessHours: [
          { professionalId: null, dayOfWeek: 0, startTime: timeOfDay("09:00"), endTime: timeOfDay("12:00") },
        ],
      });

      const slots = await service.computeSlots({ serviceIds: ["s1"], date: "2026-03-08" });

      expect(slots).toHaveLength(11);
      expect(slots[0]?.startAt).toBe("2026-03-08T13:00:00.000Z");
      expect(slots.at(-1)?.startAt).toBe("2026-03-08T15:30:00.000Z");
    });
  });
});

describe("AvailabilityService.findConflictsIn", () => {
  const conflictSetup = (overrides: Overrides = {}) => {
    const { service, tx } = setup({
      businessHours: overrides.businessHours ?? [
        { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("18:00") },
      ],
      ...overrides,
    });
    return { service, tx: tx as unknown as Prisma.TransactionClient & typeof tx };
  };

  const startAt = new Date("2026-08-05T06:00:00.000Z");
  const endAt = new Date("2026-08-05T07:00:00.000Z");

  it("reports nothing for an open window inside business hours", async () => {
    const { service, tx } = conflictSetup();

    expect(await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt })).toEqual([]);
  });

  it("names the appointment it collides with", async () => {
    const { service, tx } = conflictSetup({
      appointments: [
        {
          professionalId: "p1",
          startAt: new Date("2026-08-05T06:30:00.000Z"),
          endAt: new Date("2026-08-05T07:30:00.000Z"),
          userName: "ნინო",
        },
      ],
    });

    expect(await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt })).toEqual([
      {
        type: "appointment",
        professionalName: "Levan",
        professionalNameI18n: null,
        startAt: "2026-08-05T06:30:00.000Z",
        endAt: "2026-08-05T07:30:00.000Z",
        detail: "ნინო",
      },
    ]);
  });

  it("reports the professional's own time off against their name", async () => {
    const { service, tx } = conflictSetup({
      timeOff: [
        {
          professionalId: "p1",
          startAt: new Date("2026-08-05T06:15:00.000Z"),
          endAt: new Date("2026-08-05T06:45:00.000Z"),
          reason: "dentist",
        },
      ],
    });

    expect(await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt })).toEqual([
      {
        type: "time_off",
        professionalName: "Levan",
        professionalNameI18n: null,
        startAt: "2026-08-05T06:15:00.000Z",
        endAt: "2026-08-05T06:45:00.000Z",
        detail: "dentist",
      },
    ]);
  });

  // R160: the CMS shows the professional's name in its own language
  it("carries the professional's name translations on the conflict", async () => {
    const { service, tx } = conflictSetup({
      appointments: [
        { professionalId: "p1", startAt: new Date("2026-08-05T06:30:00.000Z"), endAt: new Date("2026-08-05T07:30:00.000Z") },
      ],
    });
    tx.professional.findUnique.mockResolvedValue({ name: "Levan", nameI18n: { ka: "ლევანი" } });

    const [conflict] = await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt });

    expect(conflict).toMatchObject({ professionalName: "Levan", professionalNameI18n: { ka: "ლევანი" } });
  });

  it("reports tenant-wide time off without attributing it to a professional", async () => {
    const { service, tx } = conflictSetup({
      timeOff: [
        {
          professionalId: null,
          startAt: new Date("2026-08-05T00:00:00.000Z"),
          endAt: new Date("2026-08-06T00:00:00.000Z"),
          reason: "public holiday",
        },
      ],
    });

    const conflicts = await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt });

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ type: "time_off", professionalName: null, professionalNameI18n: null, detail: "public holiday" });
  });

  it("flags a window that runs past closing time", async () => {
    const { service, tx } = conflictSetup({
      businessHours: [
        { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("10:30") },
      ],
    });

    const conflicts = await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt });

    expect(conflicts).toEqual([
      {
        type: "outside_business_hours",
        professionalName: "Levan",
        professionalNameI18n: null,
        startAt: null,
        endAt: null,
        detail: null,
      },
    ]);
  });

  it("flags a window on a day with no business hours", async () => {
    const { service, tx } = conflictSetup({ businessHours: [] });

    expect(await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt })).toMatchObject([
      { type: "outside_business_hours" },
    ]);
  });

  it("accepts a window spanning two back-to-back windows", async () => {
    const { service, tx } = conflictSetup({
      businessHours: [
        { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("10:30") },
        { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("10:30"), endTime: timeOfDay("18:00") },
      ],
    });

    expect(await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt })).toEqual([]);
  });

  it("flags a window that falls into the gap of a split shift", async () => {
    const { service, tx } = conflictSetup({
      businessHours: [
        { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("10:15") },
        { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("10:45"), endTime: timeOfDay("18:00") },
      ],
    });

    expect(await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt })).toMatchObject([
      { type: "outside_business_hours" },
    ]);
  });

  it("reports every collision at once so the CMS can list them", async () => {
    const { service, tx } = conflictSetup({
      businessHours: [
        { professionalId: null, dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("10:30") },
      ],
      appointments: [
        {
          professionalId: "p1",
          startAt: new Date("2026-08-05T06:00:00.000Z"),
          endAt: new Date("2026-08-05T06:30:00.000Z"),
          userName: "ნინო",
        },
      ],
      timeOff: [
        {
          professionalId: "p1",
          startAt: new Date("2026-08-05T06:30:00.000Z"),
          endAt: new Date("2026-08-05T07:00:00.000Z"),
          reason: "dentist",
        },
      ],
    });

    const conflicts = await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt });

    expect(conflicts.map((conflict) => conflict.type)).toEqual([
      "appointment",
      "time_off",
      "outside_business_hours",
    ]);
  });

  // R80: an appointment never conflicts with itself
  it("excludes the appointment being moved", async () => {
    const { service, tx } = conflictSetup();

    await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt, excludeAppointmentId: "a1" });

    expect(tx.appointment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: { not: "a1" } }) }),
    );
  });

  it("does not filter by id when nothing is being moved", async () => {
    const { service, tx } = conflictSetup();

    await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt });

    expect(tx.appointment.findMany.mock.calls[0]?.[0]?.where).not.toHaveProperty("id");
  });

  it("skips the professional lookup for an unassigned booking", async () => {
    const { service, tx } = conflictSetup({
      appointments: [{ professionalId: null, startAt, endAt, userName: "Walk-in" }],
    });

    const conflicts = await service.findConflictsIn(tx, { professionalId: null, startAt, endAt });

    expect(tx.professional.findUnique).not.toHaveBeenCalled();
    expect(conflicts[0]).toMatchObject({ professionalName: null });
  });

  it("checks the hours of every local day a midnight-straddling booking touches", async () => {
    const { service, tx } = conflictSetup();

    await service.findConflictsIn(tx, {
      professionalId: "p1",
      startAt: new Date("2026-08-05T19:00:00.000Z"),
      endAt: new Date("2026-08-05T21:00:00.000Z"),
    });

    expect(tx.businessHours.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ dayOfWeek: { in: [3, 4] } }) }),
    );
  });

  it("treats an end that lands exactly on midnight as belonging to the day before", async () => {
    const { service, tx } = conflictSetup();

    await service.findConflictsIn(tx, {
      professionalId: "p1",
      startAt: new Date("2026-08-05T19:00:00.000Z"),
      endAt: new Date("2026-08-05T20:00:00.000Z"),
    });

    expect(tx.businessHours.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ dayOfWeek: { in: [3] } }) }),
    );
  });
});

// R250: holds in the public visit flow
describe("AvailabilityService.computeVisitSlots — holds", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date("2026-08-05T00:00:00.000Z"));
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const visitSetup = (holds: Overrides["holds"] = []) =>
    setup({
      professionals: [{ id: "p1", name: "Levan", isActive: true, locationId: null }] as unknown as Overrides["professionals"],
      holds,
    });
  const query = (holdId?: string) => ({
    serviceIds: ["s1"],
    professionalIds: [null],
    locationId: null,
    date: WEDNESDAY,
    ...(holdId ? { holdId } : {}),
  });

  it("doesn't offer a time another customer is holding", async () => {
    const { service } = visitSetup([
      { professionalId: "p1", startAt: new Date("2026-08-05T05:00:00.000Z"), endAt: new Date("2026-08-05T05:30:00.000Z") },
    ]);

    const slots = await service.computeVisitSlots(query());

    expect(startTimes(slots)).not.toContain("2026-08-05T05:00:00.000Z");
    expect(startTimes(slots)).toContain("2026-08-05T05:30:00.000Z");
  });

  it("leaves the asker's own hold out, so the time they're holding stays on their list", async () => {
    const { service, tx } = visitSetup();

    await service.computeVisitSlots(query("own-hold"));

    expect(tx.slotHold.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ holdId: { not: "own-hold" } }) }),
    );
  });

  // R280: it's 04:00 Tbilisi on the day; hours open at 09:00
  it("offers nothing sooner than the salon's notice", async () => {
    jest.setSystemTime(new Date("2026-08-05T05:00:00.000Z")); // 09:00 Tbilisi
    const { service } = setup({
      professionals: [{ id: "p1", name: "Levan", isActive: true, locationId: null }] as unknown as Overrides["professionals"],
      noticeMinutes: 120,
    });

    const slots = await service.computeVisitSlots(query());

    expect(startTimes(slots)[0]).toBe("2026-08-05T07:00:00.000Z"); // 11:00
  });

  // R290
  it("offers nothing past the salon's horizon", async () => {
    const { service } = setup({
      professionals: [{ id: "p1", name: "Levan", isActive: true, locationId: null }] as unknown as Overrides["professionals"],
      advanceDays: 7,
    });

    await expect(service.computeVisitSlots({ ...query(), date: "2026-08-12" })).resolves.not.toEqual([]);
    await expect(service.computeVisitSlots({ ...query(), date: "2026-08-13" })).resolves.toEqual([]);
  });

  // system_design.md §8
  it("answers from the cache when it can, without opening a transaction", async () => {
    const cached = [{ startAt: "2026-08-05T09:00:00.000Z", endAt: "2026-08-05T09:30:00.000Z", segments: [] }];
    const { service, prisma } = setup({ cached });

    await expect(service.computeVisitSlots(query())).resolves.toBe(cached);
    expect(prisma.forTenant).not.toHaveBeenCalled();
  });

  it("caches what it computed, with the notice to reapply on read", async () => {
    const { service, cache } = setup({
      professionals: [{ id: "p1", name: "Levan", isActive: true, locationId: null }] as unknown as Overrides["professionals"],
      noticeMinutes: 60,
    });

    const slots = await service.computeVisitSlots(query());

    // Under the key fixed before the read, with the notice the planner already loaded
    expect(cache.store).toHaveBeenCalledWith("avail-key", { noticeMs: 3_600_000, slots });
  });

  it("filters by nobody's hold when the asker has none", async () => {
    const { service, tx } = visitSetup();

    await service.computeVisitSlots(query());

    expect(tx.slotHold.findMany.mock.calls[0]?.[0]?.where).not.toHaveProperty("holdId");
  });
});

// R450: "any professional" goes to whoever has the least of their day booked
describe("AvailabilityService.computeVisitSlots — fair assignment", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date("2026-08-05T00:00:00.000Z"));
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  // Hours 09:00–12:00 Tbilisi (05:00–08:00Z) for both; 11:00 local = 07:00Z, when both are free.
  const fairSetup = (overrides: Overrides) =>
    setup({
      assignments: [
        { professionalId: "p-ana", serviceId: "s1" },
        { professionalId: "p-zura", serviceId: "s1" },
      ],
      professionals: [
        { id: "p-ana", name: "Ana", isActive: true, locationId: null },
        { id: "p-zura", name: "Zura", isActive: true, locationId: null },
      ] as unknown as Overrides["professionals"],
      ...overrides,
    });
  const query = { serviceIds: ["s1"], professionalIds: [null], locationId: null, date: WEDNESDAY };
  const whoAt = (slots: { startAt: string; segments: { professionalId: string }[] }[], startAt: string) =>
    slots.find((slot) => slot.startAt === startAt)?.segments[0]?.professionalId;

  it("gives a free time to the less-booked professional, not the first by name", async () => {
    const { service } = fairSetup({
      appointments: [
        { professionalId: "p-ana", startAt: new Date("2026-08-05T05:00:00.000Z"), endAt: new Date("2026-08-05T06:00:00.000Z") },
      ],
    });

    const slots = await service.computeVisitSlots(query);

    expect(whoAt(slots, "2026-08-05T07:00:00.000Z")).toBe("p-zura");
  });

  it("turns to the other one once they're the busier", async () => {
    const { service } = fairSetup({
      appointments: [
        { professionalId: "p-zura", startAt: new Date("2026-08-05T05:00:00.000Z"), endAt: new Date("2026-08-05T06:00:00.000Z") },
      ],
    });

    const slots = await service.computeVisitSlots(query);

    expect(whoAt(slots, "2026-08-05T07:00:00.000Z")).toBe("p-ana");
  });

  it("counts another customer's live hold as booked, so two people booking at once are spread", async () => {
    const { service } = fairSetup({
      holds: [{ professionalId: "p-ana", startAt: new Date("2026-08-05T05:00:00.000Z"), endAt: new Date("2026-08-05T05:30:00.000Z") }],
    });

    const slots = await service.computeVisitSlots(query);

    expect(whoAt(slots, "2026-08-05T07:00:00.000Z")).toBe("p-zura");
  });

  it("still books a chosen professional however busy they are", async () => {
    const { service } = fairSetup({
      appointments: [
        { professionalId: "p-ana", startAt: new Date("2026-08-05T05:00:00.000Z"), endAt: new Date("2026-08-05T06:00:00.000Z") },
      ],
    });

    const slots = await service.computeVisitSlots({ ...query, professionalIds: ["p-ana"] });

    expect(whoAt(slots, "2026-08-05T07:00:00.000Z")).toBe("p-ana");
  });
});

describe("AvailabilityService.findConflictsIn — holds", () => {
  // R250 + R60: staff see a hold as a named conflict they may book over
  it("names a live hold on the professional", async () => {
    const { service, tx } = setup({
      businessHours: [{ professionalId: null, dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("18:00") }],
      holds: [
        { professionalId: "p1", startAt: new Date("2026-08-05T06:15:00.000Z"), endAt: new Date("2026-08-05T06:45:00.000Z") },
      ],
    });

    const conflicts = await service.findConflictsIn(tx as unknown as Prisma.TransactionClient, {
      professionalId: "p1",
      startAt: new Date("2026-08-05T06:00:00.000Z"),
      endAt: new Date("2026-08-05T07:00:00.000Z"),
    });

    expect(conflicts).toEqual([
      {
        type: "hold",
        professionalName: "Levan",
        professionalNameI18n: null,
        startAt: "2026-08-05T06:15:00.000Z",
        endAt: "2026-08-05T06:45:00.000Z",
        detail: null,
      },
    ]);
  });

  it("doesn't look for holds on an unassigned booking — public holds always have a professional (R240)", async () => {
    const { service, tx } = setup({
      businessHours: [{ professionalId: null, dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("18:00") }],
    });

    await service.findConflictsIn(tx as unknown as Prisma.TransactionClient, {
      professionalId: null,
      startAt: new Date("2026-08-05T06:00:00.000Z"),
      endAt: new Date("2026-08-05T07:00:00.000Z"),
    });

    expect(tx.slotHold.findMany).not.toHaveBeenCalled();
  });
});

// R630: travel time around home visits
describe("home visits", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date("2026-08-05T00:00:00.000Z"));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const appointment = (start: string, end: string, travelMinutes = 0) => ({
    professionalId: "p1",
    startAt: new Date(start),
    endAt: new Date(end),
    userName: "Nino",
    travelMinutes,
  });

  it("keeps an existing home visit's travel time free for everyone", async () => {
    // 09:00–12:00 Tbilisi; a home visit 10:00–10:30 with 30 min travel blocks 09:30–11:00
    const { service } = setup({ appointments: [appointment("2026-08-05T06:00:00.000Z", "2026-08-05T06:30:00.000Z", 30)] });
    const starts = startTimes(await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY }));
    expect(starts).toContain("2026-08-05T05:00:00.000Z");
    expect(starts).not.toContain("2026-08-05T05:30:00.000Z");
    expect(starts).not.toContain("2026-08-05T06:30:00.000Z");
    expect(starts).toContain("2026-08-05T07:00:00.000Z");
  });

  it("offers a home visit only where its own travel time is free, letting it start when work does", async () => {
    const { service } = setup({
      services: [{ id: "s1", durationMinutes: 30, place: "either" }],
      appointments: [appointment("2026-08-05T06:00:00.000Z", "2026-08-05T06:30:00.000Z")],
    });
    const starts = startTimes(await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY, place: "customer" }));
    // 09:00: travel before work starts is fine
    expect(starts).toContain("2026-08-05T05:00:00.000Z");
    expect(starts).not.toContain("2026-08-05T05:30:00.000Z");
    expect(starts).not.toContain("2026-08-05T06:30:00.000Z");
    expect(starts).toContain("2026-08-05T07:00:00.000Z");
  });

  it("drops the branch filter for a home visit", async () => {
    const { service, tx } = setup({ services: [{ id: "s1", durationMinutes: 30, place: "customer" }] });
    await service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY, place: "customer", locationId: "loc-a" });
    expect(tx.professional.findMany.mock.calls[0]?.[0]?.where).not.toHaveProperty("OR");
  });

  it("refuses a service that isn't offered at the place asked for", async () => {
    const { service } = setup();
    await expect(service.computeSlots({ serviceIds: ["s1"], date: WEDNESDAY, place: "customer" })).rejects.toThrow(
      `"s1" isn't offered at the customer's address`,
    );
  });

  describe("conflicts", () => {
    const conflictTx = (overrides: Overrides) => {
      const { service, tx } = setup({
        businessHours: [{ professionalId: null, dayOfWeek: 3, startTime: timeOfDay("09:00"), endTime: timeOfDay("18:00") }],
        ...overrides,
      });
      return { service, tx: tx as unknown as Prisma.TransactionClient };
    };
    const startAt = new Date("2026-08-05T06:00:00.000Z");
    const endAt = new Date("2026-08-05T07:00:00.000Z");

    it("counts a booking inside the travel time of the one being checked", async () => {
      const { service, tx } = conflictTx({ appointments: [appointment("2026-08-05T07:15:00.000Z", "2026-08-05T07:45:00.000Z")] });
      expect(await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt })).toEqual([]);
      const conflicts = await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt, travelMinutes: 30 });
      expect(conflicts.map((conflict) => conflict.type)).toEqual(["appointment"]);
    });

    it("counts the travel time of an existing home visit", async () => {
      const { service, tx } = conflictTx({ appointments: [appointment("2026-08-05T07:15:00.000Z", "2026-08-05T07:45:00.000Z", 30)] });
      const conflicts = await service.findConflictsIn(tx, { professionalId: "p1", startAt, endAt });
      expect(conflicts.map((conflict) => conflict.detail)).toEqual(["Nino"]);
    });
  });
});

// R640: booking by time first — a start picked before the services
describe("AvailabilityService — booking by time first", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date("2026-08-05T00:00:00.000Z"));
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  // Open 09:00–12:00 Tbilisi (05:00–08:00Z). s1 (30 min) is Levan's, s2 (90 min) is Nino's.
  // Levan is booked 09:00–10:00, Nino 10:30–12:00.
  const timeFirst = (overrides: Overrides = {}) =>
    setup({
      services: [
        { id: "s1", durationMinutes: 30 },
        { id: "s2", durationMinutes: 90 },
      ],
      assignments: [
        { professionalId: "p1", serviceId: "s1" },
        { professionalId: "p2", serviceId: "s2" },
      ],
      professionals: [
        { id: "p1", name: "Levan", isActive: true, locationId: null },
        { id: "p2", name: "Nino", isActive: true, locationId: null },
      ] as unknown as Overrides["professionals"],
      appointments: [
        { professionalId: "p1", startAt: new Date("2026-08-05T05:00:00.000Z"), endAt: new Date("2026-08-05T06:00:00.000Z") },
        { professionalId: "p2", startAt: new Date("2026-08-05T06:30:00.000Z"), endAt: new Date("2026-08-05T08:00:00.000Z") },
      ],
      ...overrides,
    });
  const at = (time: string, serviceIds: string[] = []) => ({ date: WEDNESDAY, time, serviceIds });

  it("offers every start at which some service can begin, and none at which nothing can", async () => {
    const { service } = timeFirst();

    const starts = await service.computeOpenStarts({ date: WEDNESDAY });

    // 09:00 is Nino's 90 minutes; from 10:00 on, Levan's 30 — the last at 11:30
    expect(starts[0]).toBe("2026-08-05T05:00:00.000Z");
    expect(starts).not.toContain("2026-08-05T05:15:00.000Z");
    expect(starts).toContain("2026-08-05T06:00:00.000Z");
    expect(starts[starts.length - 1]).toBe("2026-08-05T07:30:00.000Z");
  });

  // R290
  it("offers no starts past the salon's horizon", async () => {
    const { service } = timeFirst({ advanceDays: 7 });

    await expect(service.computeOpenStarts({ date: "2026-08-13" })).resolves.toEqual([]);
  });

  it("lists only the services that can start at the chosen time", async () => {
    const { service } = timeFirst();

    await expect(service.computeStartFit(at("09:00"))).resolves.toEqual({
      fits: true,
      serviceIds: ["s2"],
      professionalIds: [],
    });
  });

  it("adds a service only if the whole visit still fits back to back", async () => {
    const { service } = timeFirst();

    // Levan's 10:00–10:30, then Nino would need 10:30–12:00 — she's booked
    const fit = await service.computeStartFit(at("10:00", ["s1"]));

    expect(fit).toEqual({ fits: true, serviceIds: [], professionalIds: ["p1"] });
  });

  it("says when what was picked no longer fits at that time", async () => {
    const { service } = timeFirst();

    await expect(service.computeStartFit(at("09:00", ["s1"]))).resolves.toEqual({
      fits: false,
      serviceIds: [],
      professionalIds: [],
    });
  });

  it("names only the people free to do the whole visit then", async () => {
    const { service } = timeFirst({
      assignments: [
        { professionalId: "p1", serviceId: "s1" },
        { professionalId: "p2", serviceId: "s1" },
        { professionalId: "p2", serviceId: "s2" },
      ],
    });

    // At 09:00 Levan is booked; Nino is free
    await expect(service.computeStartFit(at("09:00", ["s1"]))).resolves.toMatchObject({
      fits: true,
      professionalIds: ["p2"],
    });
  });

  // R630: one visit, one place
  it("refuses a picked service that isn't offered at the place", async () => {
    const { service } = timeFirst();

    await expect(service.computeStartFit({ ...at("10:00", ["s1"]), place: "customer" })).rejects.toThrow(
      BadRequestException,
    );
  });

  it("rejects a time that isn't HH:mm before opening a transaction", async () => {
    const { service, prisma } = timeFirst();

    await expect(service.computeStartFit(at("10am"))).rejects.toThrow(BadRequestException);
    expect(prisma.forTenant).not.toHaveBeenCalled();
  });
});

// "Anyone available" on a staff booking in the CMS (R450 for staff)
describe("AvailabilityService.pickProfessionalAt", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date("2026-08-05T00:00:00.000Z"));
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  // Open 09:00–12:00 Tbilisi. Both do s1; Levan is booked 09:00–10:00.
  const twoPeople = (overrides: Overrides = {}) =>
    setup({
      assignments: [
        { professionalId: "p1", serviceId: "s1" },
        { professionalId: "p2", serviceId: "s1" },
      ],
      professionals: [
        { id: "p1", name: "Levan", isActive: true, locationId: null },
        { id: "p2", name: "Nino", isActive: true, locationId: null },
      ] as unknown as Overrides["professionals"],
      appointments: [
        { professionalId: "p1", startAt: new Date("2026-08-05T05:00:00.000Z"), endAt: new Date("2026-08-05T06:00:00.000Z") },
      ],
      ...overrides,
    });
  const at = (time: string) => ({ serviceIds: ["s1"], locationId: null, date: WEDNESDAY, time });

  it("gives the booking to someone free then", async () => {
    const { service } = twoPeople();

    await expect(service.pickProfessionalAt(at("09:00"))).resolves.toBe("p2");
  });

  it("prefers whoever has less of their day booked", async () => {
    const { service } = twoPeople();

    // Both are free at 10:00; Levan already has an hour booked
    await expect(service.pickProfessionalAt(at("10:00"))).resolves.toBe("p2");
  });

  it("answers null when nobody who does it is free", async () => {
    const { service } = twoPeople({
      appointments: [
        { professionalId: "p1", startAt: new Date("2026-08-05T05:00:00.000Z"), endAt: new Date("2026-08-05T06:00:00.000Z") },
        { professionalId: "p2", startAt: new Date("2026-08-05T05:00:00.000Z"), endAt: new Date("2026-08-05T06:00:00.000Z") },
      ],
    });

    await expect(service.pickProfessionalAt(at("09:00"))).resolves.toBeNull();
  });

  // Staff in the CMS aren't bound by the online booking rules
  it("ignores the salon's minimum notice and booking horizon", async () => {
    jest.setSystemTime(new Date("2026-08-05T05:00:00.000Z")); // 09:00 Tbilisi
    const { service } = twoPeople({ noticeMinutes: 120, advanceDays: 0 });

    await expect(service.pickProfessionalAt(at("09:15"))).resolves.toBe("p2");
  });
});
