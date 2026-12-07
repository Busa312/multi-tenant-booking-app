import { BadRequestException, ForbiddenException, HttpException } from "@nestjs/common";
import * as bcrypt from "bcryptjs";
import type { ConfigService } from "@nestjs/config";
import { AccountDeletionService } from "./account-deletion.service.js";
import type { PrismaService } from "../prisma/prisma.service.js";
import type { TenantContextService } from "../tenant/tenant-context.service.js";
import type { TenantResolverService } from "../tenant/tenant-resolver.service.js";
import type { RevalidationService } from "../cms/revalidation.service.js";
import type { RateLimitService } from "../rate-limit/rate-limit.service.js";

const TENANT = "11111111-1111-4111-8111-111111111111";
const OWNER = "22222222-2222-4222-8222-222222222222";
const PASSWORD = "owner password 1";
const NOW = new Date("2026-12-07T10:00:00Z");

interface TenantRow {
  name: string;
  subdomain: string;
  customDomain: string | null;
  domainVerifiedAt: Date | null;
  deletionRequestedAt: Date | null;
  deletionRequestedBy: string | null;
}

function setup(tenant: Partial<TenantRow> = {}, { allowed = true } = {}) {
  const row: TenantRow | null = {
    name: "Beauty Salon",
    subdomain: "salon",
    customDomain: null,
    domainVerifiedAt: null,
    deletionRequestedAt: null,
    deletionRequestedBy: null,
    ...tenant,
  };
  const state = { tenant: row as TenantRow | null, erasedOrder: [] as string[], archived: [] as unknown[] };
  const deleteMany = (table: string) => jest.fn(async () => (state.erasedOrder.push(table), { count: 1 }));
  const tx = {
    tenant: {
      findUnique: jest.fn(async () => state.tenant),
      findUniqueOrThrow: jest.fn(async () => state.tenant),
      update: jest.fn(async ({ data }: { data: Partial<TenantRow> }) => Object.assign(state.tenant ?? {}, data)),
      updateMany: jest.fn(async ({ data }: { data: Partial<TenantRow> }) => {
        if (!state.tenant?.deletionRequestedAt) return { count: 0 };
        Object.assign(state.tenant, data);
        return { count: 1 };
      }),
      delete: jest.fn(async () => {
        state.erasedOrder.push("tenant");
        state.tenant = null;
      }),
    },
    tenantUser: {
      findFirst: jest.fn(async () => ({ passwordHash: bcrypt.hashSync(PASSWORD, 4) })),
      updateMany: jest.fn(async () => ({ count: 2 })),
    },
    pushSubscription: { deleteMany: jest.fn(async () => ({ count: 1 })) },
    slotHold: { deleteMany: jest.fn(async () => ({ count: 0 })) },
    subscription: { updateMany: jest.fn(async () => ({ count: 1 })) },
    subscriptionPayment: {
      findMany: jest.fn(async () => [
        {
          id: "p1",
          orderId: `${TENANT}.renewal.1`,
          kind: "renewal",
          planId: "early",
          amount: "60.00",
          extraTextsAmount: "0",
          periodStart: null,
          periodEnd: null,
          status: "approved",
          flittPaymentId: "f1",
          cardMasked: "4444 55XX XXXX 1111",
          failureReason: null,
          createdAt: NOW,
          settledAt: NOW,
        },
      ]),
    },
    invoiceArchive: { createMany: jest.fn(async ({ data }: { data: unknown[] }) => (state.archived.push(...data), { count: data.length })) },
    appointment: { count: jest.fn(async () => 3), deleteMany: deleteMany("appointment") },
    appointmentService: { deleteMany: deleteMany("appointmentService") },
    visit: { deleteMany: deleteMany("visit") },
    $queryRaw: jest.fn(async () => (state.tenant?.deletionRequestedAt ? [{ id: TENANT }] : [])),
  };
  const prisma = {
    forTenant: (fn: (client: typeof tx) => unknown) => fn(tx),
    client: { tenant: { findMany: jest.fn(async () => (state.tenant?.deletionRequestedAt ? [{ id: TENANT }] : [])) } },
  } as unknown as PrismaService;
  const tenantContext = {
    current: { tenantId: TENANT },
    runWithTenant: (_id: string, fn: () => unknown) => fn(),
  } as unknown as TenantContextService;
  const resolver = { invalidate: jest.fn(async () => undefined) };
  const revalidation = { revalidateTenant: jest.fn(async () => undefined) };
  const limits = { hit: jest.fn(async () => ({ allowed, retryAfterSeconds: allowed ? 0 : 60 })), reset: jest.fn(async () => undefined) };
  const config = { get: (key: string) => ({ PUBLIC_SITE_BASE_DOMAIN: "book-it.ge" })[key] } as unknown as ConfigService;
  const service = new AccountDeletionService(
    prisma,
    tenantContext,
    resolver as unknown as TenantResolverService,
    revalidation as unknown as RevalidationService,
    limits as unknown as RateLimitService,
    config,
  );
  return { service, tx, state, resolver, revalidation, limits };
}

// R660: deleting a business account
describe("AccountDeletionService", () => {
  describe("the owner deletes the account", () => {
    it("takes it offline at once and says when it will be erased", async () => {
      const { service, tx, state, resolver, revalidation } = setup();

      const result = await service.deleteByOwner(OWNER, { subdomain: "Salon", password: PASSWORD }, NOW);

      expect(result).toEqual({ eraseAt: "2027-01-06T10:00:00.000Z" });
      expect(state.tenant).toMatchObject({ deletionRequestedAt: NOW, deletionRequestedBy: "owner" });
      // Every session of every login ends; staff devices get no more alerts.
      expect(tx.tenantUser.updateMany).toHaveBeenCalledWith({ where: { tenantId: TENANT }, data: { sessionVersion: { increment: 1 } } });
      expect(tx.pushSubscription.deleteMany).toHaveBeenCalledWith({ where: { tenantId: TENANT } });
      // Nothing renews, and the card token goes now.
      expect(tx.subscription.updateMany).toHaveBeenCalledWith({
        where: { tenantId: TENANT },
        data: { cancelAtPeriodEnd: true, rectoken: null, cardMasked: null, cardBrand: null },
      });
      // The booking site follows at once.
      expect(resolver.invalidate).toHaveBeenCalledWith("salon.book-it.ge");
      expect(revalidation.revalidateTenant).toHaveBeenCalledWith(expect.objectContaining({ subdomain: "salon" }));
    });

    it("refuses when the workspace name typed isn't this account's", async () => {
      const { service, state } = setup();

      await expect(service.deleteByOwner(OWNER, { subdomain: "other", password: PASSWORD }, NOW)).rejects.toThrow(BadRequestException);
      expect(state.tenant?.deletionRequestedAt).toBeNull();
    });

    it("refuses a wrong password with 403, never 401 (the session itself is fine)", async () => {
      const { service, state } = setup();

      await expect(service.deleteByOwner(OWNER, { subdomain: "salon", password: "nope" }, NOW)).rejects.toThrow(ForbiddenException);
      expect(state.tenant?.deletionRequestedAt).toBeNull();
    });

    it("stops taking passwords after too many wrong ones", async () => {
      const { service } = setup({}, { allowed: false });

      const error = await service.deleteByOwner(OWNER, { subdomain: "salon", password: PASSWORD }, NOW).catch((caught: unknown) => caught);
      expect((error as HttpException).getStatus()).toBe(429);
    });

    it("changes nothing when deleted twice: the first 30 days stand", async () => {
      const first = new Date("2026-12-01T10:00:00Z");
      const { service, tx } = setup({ deletionRequestedAt: first, deletionRequestedBy: "owner" });

      await expect(service.deleteByOwner(OWNER, { subdomain: "salon", password: PASSWORD }, NOW)).resolves.toEqual({
        eraseAt: "2026-12-31T10:00:00.000Z",
      });
      expect(tx.tenant.update).not.toHaveBeenCalled();
    });

    it("tells the owner how many bookings are still to come", async () => {
      const { service, tx } = setup();

      await expect(service.preview(NOW)).resolves.toEqual({ upcomingBookings: 3, eraseAfterDays: 30 });
      expect(tx.appointment.count).toHaveBeenCalledWith({ where: { tenantId: TENANT, status: "booked", startAt: { gte: NOW } } });
    });
  });

  it("lets the platform admin delete a salon by typing its subdomain", async () => {
    const { service, state } = setup();

    await expect(service.deleteByAdmin(TENANT, "nope", NOW)).rejects.toThrow(BadRequestException);
    await service.deleteByAdmin(TENANT, "salon", NOW);

    expect(state.tenant).toMatchObject({ deletionRequestedAt: NOW, deletionRequestedBy: "admin" });
  });

  describe("restoring", () => {
    it("brings a deleted salon back online", async () => {
      const { service, state, resolver } = setup({ deletionRequestedAt: NOW, deletionRequestedBy: "owner" });

      await service.restore(TENANT);

      expect(state.tenant).toMatchObject({ deletionRequestedAt: null, deletionRequestedBy: null });
      expect(resolver.invalidate).toHaveBeenCalledWith("salon.book-it.ge");
    });

    it("refuses a salon that isn't deleted", async () => {
      const { service } = setup();

      await expect(service.restore(TENANT)).rejects.toThrow(BadRequestException);
    });
  });

  describe("erasing", () => {
    const deletedAt = new Date("2026-11-01T10:00:00Z");

    it("keeps the invoices in the platform's archive and erases everything else, children that restrict first", async () => {
      const { service, state } = setup({ deletionRequestedAt: deletedAt, deletionRequestedBy: "owner" });

      await expect(service.eraseDue(NOW)).resolves.toBe(1);

      expect(state.archived).toEqual([
        expect.objectContaining({ id: "p1", formerTenantId: TENANT, tenantName: "Beauty Salon", tenantSubdomain: "salon", amount: "60.00", cardMasked: "4444 55XX XXXX 1111" }),
      ]);
      expect(state.erasedOrder).toEqual(["appointmentService", "appointment", "visit", "tenant"]);
      expect(state.tenant).toBeNull();
    });

    it("leaves a salon restored meanwhile alone", async () => {
      const { service, state, tx } = setup({ deletionRequestedAt: deletedAt, deletionRequestedBy: "owner" });
      // Found as due, then restored before its lock was taken.
      tx.$queryRaw.mockImplementationOnce(async () => {
        if (state.tenant) state.tenant.deletionRequestedAt = null;
        return [];
      });

      await expect(service.eraseDue(NOW)).resolves.toBe(0);
      expect(tx.tenant.delete).not.toHaveBeenCalled();
      expect(state.archived).toEqual([]);
    });
  });
});
