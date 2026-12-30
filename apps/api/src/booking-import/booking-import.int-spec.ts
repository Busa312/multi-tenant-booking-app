import type { ConfigService } from "@nestjs/config";
import type { PrismaClient } from "../../generated/prisma/index.js";
import type { AvailabilityCacheService } from "../booking/availability-cache.service.js";
import { AvailabilityService } from "../booking/availability.service.js";
import { BookingService } from "../booking/booking.service.js";
import { VisitService } from "../booking/visit.service.js";
import { BillingService } from "../billing/billing.service.js";
import { FlittClient } from "../billing/flitt.client.js";
import { MarketingRebuild } from "../billing/marketing-rebuild.service.js";
import { PlanCatalog } from "../billing/plan-catalog.service.js";
import { RevalidationService } from "../cms/revalidation.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { asTenant, createTenant, dropTenant, ownerClient, tbilisiDate, type TenantFixture } from "../testing/integration-fixtures.js";
import { BookingImportService } from "./booking-import.service.js";

/**
 * R720 against the real database: a business that is open for bookings stays
 * open while its owner checks or imports a file. The file is stopped halfway,
 * its transaction still open, while a customer books.
 */
describe("Importing while customers book (integration)", () => {
  const FIRST_DAY = tbilisiDate(5);
  const SECOND_DAY = tbilisiDate(6);
  let owner: PrismaClient;
  let prisma: PrismaService;
  let context: TenantContextService;
  let visits: VisitService;
  let imports: BookingImportService;
  let tenant: TenantFixture;
  /** Called after a row was written, before its transaction goes on. */
  let afterRow: (date: string) => Promise<void> = async () => undefined;

  beforeAll(async () => {
    owner = ownerClient();
    context = new TenantContextService();
    prisma = new PrismaService(context);
    await prisma.onModuleInit();
    const uncached = { get: async () => null, set: async () => undefined } as unknown as AvailabilityCacheService;
    const availability = new AvailabilityService(prisma, context, uncached);
    const config = { get: () => undefined } as unknown as ConfigService;
    const billing = new BillingService(prisma, context, new FlittClient(config), new RevalidationService(config), new PlanCatalog(prisma, new MarketingRebuild(config)));
    const booking = new BookingService(prisma, context, availability);
    visits = new VisitService(prisma, context, availability, booking, billing);
    const pausing = {
      createIn: async (...args: Parameters<BookingService["createIn"]>) => {
        const created = await booking.createIn(...args);
        await afterRow(args[1].date);
        return created;
      },
    } as unknown as BookingService;
    imports = new BookingImportService(prisma, context, pausing, availability);
    tenant = await createTenant(owner, "import");
    await owner.tenantUser.create({ data: { tenantId: tenant.tenantId, email: "owner@example.ge", passwordHash: "x", role: "owner" } });
  });

  afterEach(async () => {
    afterRow = async () => undefined;
    await owner.appointmentService.deleteMany({ where: { tenantId: tenant.tenantId } });
    await owner.appointment.deleteMany({ where: { tenantId: tenant.tenantId } });
  });

  afterAll(async () => {
    await dropTenant(owner, tenant.tenantId);
    await prisma.onModuleDestroy();
    await owner.$disconnect();
  });

  const row = (date: string, time: string, phone: string) => `${date},${time},Imported,${phone},Cut import`;
  const run = (commit: boolean, ...rows: string[]) =>
    asTenant(context, tenant.tenantId, () =>
      imports.run({ fileName: "b.csv", data: Buffer.from(["Date,Time,Customer name,Phone,Service 1", ...rows].join("\n")).toString("base64"), commit }),
    );
  const book = (date: string, time: string) =>
    asTenant(context, tenant.tenantId, () =>
      visits.create({ serviceIds: [tenant.serviceId], professionalIds: [tenant.professionalId], date, time, userName: "Customer", phoneNumber: "+995555000111" }),
    );

  /** Runs the file up to the first row of `date`, lets a customer book, then lets the file finish. */
  const bookMeanwhile = async (date: string, start: () => ReturnType<typeof run>, booking: () => Promise<unknown>) => {
    let go!: () => void;
    const gate = new Promise<void>((resolve) => (go = resolve));
    const reached = new Promise<void>((resolve) => {
      afterRow = async (rowDate) => {
        if (rowDate !== date) return;
        resolve();
        await gate;
      };
    });
    const running = start();
    await Promise.race([reached, running]);
    try {
      await booking();
    } finally {
      go();
    }
    return running;
  };

  it("a check doesn't make a customer booking the same day wait, and keeps nothing", async () => {
    const result = await bookMeanwhile(
      FIRST_DAY,
      () => run(false, row(FIRST_DAY, "10:00", "555100001"), row(FIRST_DAY, "12:00", "555100002")),
      () => book(FIRST_DAY, "15:00"),
    );

    expect(result.counts.ready).toBe(2);
    expect(await owner.appointment.count({ where: { tenantId: tenant.tenantId } })).toBe(1);
  });

  it("an import holds only the day it is writing", async () => {
    const result = await bookMeanwhile(
      SECOND_DAY,
      () => run(true, row(SECOND_DAY, "10:00", "555100003"), row(FIRST_DAY, "10:00", "555100004")),
      () => book(FIRST_DAY, "15:00"),
    );

    // Answered in the file's order, though written a day at a time
    expect(result.rows.map((r) => [r.row, r.outcome])).toEqual([[2, "imported"], [3, "imported"]]);
    expect(await owner.appointment.count({ where: { tenantId: tenant.tenantId } })).toBe(3);
  });

  it("two imports at once, their days in opposite order, both finish", async () => {
    const results = await Promise.all([
      run(true, row(FIRST_DAY, "10:00", "555100005"), row(SECOND_DAY, "10:00", "555100006")),
      run(true, row(SECOND_DAY, "13:00", "555100007"), row(FIRST_DAY, "13:00", "555100008")),
    ]);
    expect(results.map((r) => r.counts.imported)).toEqual([2, 2]);
  });
});
