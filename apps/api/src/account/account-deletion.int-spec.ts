import type { ConfigService } from "@nestjs/config";
import type { PrismaClient } from "../../generated/prisma/index.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import type { TenantResolverService } from "../tenant/tenant-resolver.service.js";
import type { RevalidationService } from "../cms/revalidation.service.js";
import type { RateLimitService } from "../rate-limit/rate-limit.service.js";
import { createTenant, dropTenant, ownerClient, type TenantFixture } from "../testing/integration-fixtures.js";
import { AccountDeletionService } from "./account-deletion.service.js";

const DAY_MS = 86_400_000;

/**
 * R660: erasing a deleted account against the real database, as the real
 * runtime role — RLS on, the foreign keys as they are. Salon A was deleted 31
 * days ago and has a branch, a multi-service visit and a paid invoice; salon B
 * is live. A is erased with its invoice archived; B keeps everything.
 */
describe("erasing a deleted account (integration)", () => {
  let owner: PrismaClient;
  let prisma: PrismaService;
  let deletion: AccountDeletionService;
  let a: TenantFixture;
  let b: TenantFixture;
  let orderId: string;

  /** A visit at a branch, with its service line: rows behind every RESTRICT the erase has to respect. */
  async function bookedVisit(tenant: TenantFixture) {
    const location = await owner.location.create({ data: { tenantId: tenant.tenantId, name: "Main", addressLine: "1 Street", position: 0 } });
    const visit = await owner.visit.create({ data: { tenantId: tenant.tenantId } });
    const start = new Date(Date.now() + 2 * DAY_MS);
    const appointment = await owner.appointment.create({
      data: {
        tenantId: tenant.tenantId,
        professionalId: tenant.professionalId,
        locationId: location.id,
        visitId: visit.id,
        userName: "Erase Test",
        phoneNumber: "+995555700002",
        phoneKey: "995555700002",
        email: "",
        startAt: start,
        endAt: new Date(start.getTime() + 3_600_000),
        price: "40.00",
      },
    });
    await owner.appointmentService.create({
      data: { tenantId: tenant.tenantId, appointmentId: appointment.id, serviceId: tenant.serviceId, position: 0, durationMinutes: 60, price: "40.00" },
    });
  }

  beforeAll(async () => {
    owner = ownerClient();
    const context = new TenantContextService();
    prisma = new PrismaService(context);
    await prisma.onModuleInit();
    const config = { get: () => undefined } as unknown as ConfigService;
    deletion = new AccountDeletionService(
      prisma,
      context,
      { invalidate: async () => undefined } as unknown as TenantResolverService,
      { revalidateTenant: async () => undefined } as unknown as RevalidationService,
      { hit: async () => ({ allowed: true, retryAfterSeconds: 0 }), reset: async () => undefined } as unknown as RateLimitService,
      config,
    );

    a = await createTenant(owner, "erase-a");
    b = await createTenant(owner, "erase-b");
    await bookedVisit(a);
    await bookedVisit(b);
    orderId = `${a.tenantId}.signup.int`;
    await owner.subscription.create({ data: { tenantId: a.tenantId, planId: "early", trialEndsAt: new Date(), rectoken: null } });
    await owner.subscriptionPayment.create({
      data: { tenantId: a.tenantId, orderId, kind: "signup", planId: "early", amount: "60.00", status: "approved", cardMasked: "4444 55XX XXXX 1111" },
    });
    await owner.tenant.update({
      where: { id: a.tenantId },
      data: { deletionRequestedAt: new Date(Date.now() - 31 * DAY_MS), deletionRequestedBy: "owner" },
    });
  });

  afterAll(async () => {
    // A is gone if the test passed; dropping is for a failed run.
    if (await owner.tenant.findUnique({ where: { id: a.tenantId } })) await dropTenant(owner, a.tenantId);
    await owner.location.deleteMany({ where: { tenantId: b.tenantId } }).catch(() => undefined);
    await dropTenant(owner, b.tenantId);
    await owner.invoiceArchive.deleteMany({ where: { formerTenantId: a.tenantId } });
    await prisma.onModuleDestroy();
    await owner.$disconnect();
  });

  it("erases the deleted salon, keeps its invoice in the archive, and leaves the live salon alone", async () => {
    await expect(deletion.eraseDue()).resolves.toBeGreaterThanOrEqual(1);

    await expect(owner.tenant.findUnique({ where: { id: a.tenantId } })).resolves.toBeNull();
    await expect(owner.appointment.count({ where: { tenantId: a.tenantId } })).resolves.toBe(0);
    await expect(owner.location.count({ where: { tenantId: a.tenantId } })).resolves.toBe(0);
    await expect(owner.subscriptionPayment.count({ where: { tenantId: a.tenantId } })).resolves.toBe(0);
    await expect(owner.invoiceArchive.findUnique({ where: { orderId } })).resolves.toMatchObject({
      formerTenantId: a.tenantId,
      status: "approved",
      cardMasked: "4444 55XX XXXX 1111",
    });

    await expect(owner.tenant.findUnique({ where: { id: b.tenantId } })).resolves.not.toBeNull();
    await expect(owner.appointment.count({ where: { tenantId: b.tenantId } })).resolves.toBe(1);
  });
});
