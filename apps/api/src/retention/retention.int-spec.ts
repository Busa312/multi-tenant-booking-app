import type { PrismaClient } from "../../generated/prisma/index.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { createTenant, dropTenant, ownerClient, type TenantFixture } from "../testing/integration-fixtures.js";
import { RetentionService } from "./retention.service.js";

const DAY_MS = 86_400_000;

/**
 * R680 against the real database, as the RLS-bound runtime role: a booking
 * from three years ago loses its customer's details, last month's keeps them,
 * and a seven-year-old invoice is deleted while a recent one stays.
 */
describe("retention (integration)", () => {
  let owner: PrismaClient;
  let prisma: PrismaService;
  let retention: RetentionService;
  let tenant: TenantFixture;

  const booking = (daysAgo: number, name: string) =>
    owner.appointment.create({
      data: {
        tenantId: tenant.tenantId,
        professionalId: tenant.professionalId,
        userName: name,
        phoneNumber: "+995555700003",
        phoneKey: "995555700003",
        email: "",
        notes: "Allergic to latex",
        startAt: new Date(Date.now() - daysAgo * DAY_MS),
        endAt: new Date(Date.now() - daysAgo * DAY_MS + 3_600_000),
        price: "40.00",
        status: "completed",
      },
    });

  beforeAll(async () => {
    owner = ownerClient();
    const context = new TenantContextService();
    prisma = new PrismaService(context);
    await prisma.onModuleInit();
    retention = new RetentionService(prisma, context);
    tenant = await createTenant(owner, "retention");
  });

  afterAll(async () => {
    await owner.subscriptionPayment.deleteMany({ where: { tenantId: tenant.tenantId } });
    await dropTenant(owner, tenant.tenantId);
    await prisma.onModuleDestroy();
    await owner.$disconnect();
  });

  it("anonymizes bookings over two years old, keeps newer ones whole, and deletes invoices past six years", async () => {
    const old = await booking(3 * 365, "Old Customer");
    const recent = await booking(30, "Recent Customer");
    // Eight years, not seven: 7 × 365 days before 30 December is still inside the six full years kept.
    const oldInvoice = await owner.subscriptionPayment.create({
      data: { tenantId: tenant.tenantId, orderId: `${tenant.tenantId}.renewal.old`, kind: "renewal", amount: "60.00", status: "approved", createdAt: new Date(Date.now() - 8 * 365 * DAY_MS) },
    });
    const newInvoice = await owner.subscriptionPayment.create({
      data: { tenantId: tenant.tenantId, orderId: `${tenant.tenantId}.renewal.new`, kind: "renewal", amount: "60.00", status: "approved" },
    });

    await retention.run();

    await expect(owner.appointment.findUnique({ where: { id: old.id } })).resolves.toMatchObject({
      userName: "",
      phoneNumber: "",
      phoneKey: "",
      notes: null,
      price: expect.anything(),
      status: "completed",
      anonymizedAt: expect.any(Date),
    });
    await expect(owner.appointment.findUnique({ where: { id: recent.id } })).resolves.toMatchObject({
      userName: "Recent Customer",
      notes: "Allergic to latex",
      anonymizedAt: null,
    });
    await expect(owner.subscriptionPayment.findUnique({ where: { id: oldInvoice.id } })).resolves.toBeNull();
    await expect(owner.subscriptionPayment.findUnique({ where: { id: newInvoice.id } })).resolves.not.toBeNull();
  });
});
