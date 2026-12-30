import type { PrismaService } from "../prisma/prisma.service.js";
import type { TenantContextService } from "../tenant/tenant-context.service.js";
import { SmsLogService } from "./sms-log.service.js";
import type { TrialSmsAlertService } from "./trial-sms-alert.service.js";

const setup = (check: () => Promise<void>) => {
  const create = jest.fn().mockResolvedValue({});
  const service = new SmsLogService(
    { forTenant: (fn: (tx: unknown) => unknown) => fn({ smsMessage: { create } }) } as unknown as PrismaService,
    { currentOrNull: { tenantId: "t1" } } as unknown as TenantContextService,
    { check: jest.fn(check) } as unknown as TrialSmsAlertService,
  );
  return { service, create };
};

describe("SmsLogService", () => {
  // R500 + R730: the alert is an email to staff; the customer waiting for this text mustn't wait for it
  it("counts a text without waiting for the staff alert", async () => {
    const { service, create } = setup(() => new Promise<void>(() => undefined));
    await service.record("otp", 2);
    expect(create).toHaveBeenCalledWith({ data: { tenantId: "t1", kind: "otp", parts: 2 } });
  });

  it("takes an alert that fails in its stride", async () => {
    const { service } = setup(() => Promise.reject(new Error("mail is down")));
    await expect(service.record("otp", 1)).resolves.toBeUndefined();
    await new Promise((resolve) => setImmediate(resolve));
  });
});
