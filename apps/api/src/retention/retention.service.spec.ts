import { RetentionService } from "./retention.service.js";
import type { PrismaService } from "../prisma/prisma.service.js";
import type { TenantContextService } from "../tenant/tenant-context.service.js";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2033-03-01T12:00:00Z");

function setup() {
  const current = { tenantId: "" };
  const tx = {
    appointment: { updateMany: jest.fn(async () => ({ count: current.tenantId === A ? 4 : 0 })) },
    subscriptionPayment: { deleteMany: jest.fn(async () => ({ count: 1 })) },
  };
  const prisma = {
    forTenant: (fn: (client: typeof tx) => unknown) => fn(tx),
    client: {
      tenant: { findMany: jest.fn(async () => [{ id: A }, { id: B }]) },
      invoiceArchive: { deleteMany: jest.fn(async () => ({ count: 2 })) },
    },
  };
  const tenantContext = {
    runWithTenant: async (id: string, fn: () => Promise<unknown>) => {
      current.tenantId = id;
      return fn();
    },
  } as unknown as TenantContextService;
  return { service: new RetentionService(prisma as unknown as PrismaService, tenantContext), tx, prisma };
}

// R680
describe("RetentionService", () => {
  it("anonymizes each business's bookings that started over two years ago, and only those still holding details", async () => {
    const { service, tx } = setup();

    const pass = await service.run(NOW);

    expect(tx.appointment.updateMany).toHaveBeenCalledWith({
      where: { tenantId: A, startAt: { lt: new Date("2031-03-01T12:00:00Z") }, anonymizedAt: null },
      data: expect.objectContaining({ userName: "", phoneNumber: "", phoneKey: "", notes: null, customerAddress: null, anonymizedAt: NOW }),
    });
    expect(tx.appointment.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: B }) }));
    expect(pass.anonymizedBookings).toBe(4);
  });

  it("deletes invoices from before the sixth full year back — each business's and the archive's", async () => {
    const { service, tx, prisma } = setup();
    const before = new Date("2026-12-31T20:00:00Z");

    const pass = await service.run(NOW);

    expect(tx.subscriptionPayment.deleteMany).toHaveBeenCalledWith({ where: { tenantId: A, createdAt: { lt: before } } });
    expect(prisma.client.invoiceArchive.deleteMany).toHaveBeenCalledWith({ where: { createdAt: { lt: before } } });
    expect(pass).toMatchObject({ deletedInvoices: 2, deletedArchivedInvoices: 2 });
  });

  it("carries on with the other businesses when one fails", async () => {
    const { service, tx } = setup();
    tx.appointment.updateMany.mockRejectedValueOnce(new Error("boom"));

    await expect(service.run(NOW)).resolves.toMatchObject({ anonymizedBookings: 0 });
    expect(tx.appointment.updateMany).toHaveBeenCalledTimes(2);
  });
});
