import type { ConfigService } from "@nestjs/config";
import type { PrismaService } from "../prisma/prisma.service.js";
import type { TenantContextService } from "../tenant/tenant-context.service.js";
import type { MailService } from "./mail.service.js";
import { TRIAL_SMS_ALERT_ABOVE, TrialSmsAlertService } from "./trial-sms-alert.service.js";

const NOW = new Date("2026-12-30T10:00:00Z");
const day = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
const TRIAL = { free: false, trialEndsAt: day(5), paidThrough: null as Date | null, cancelAtPeriodEnd: false };

const setup = (options: { sent?: number; tenant?: object; subscription?: Partial<typeof TRIAL>; emailed?: boolean; to?: string } = {}) => {
  const updateMany = jest.fn().mockResolvedValue({ count: 1 });
  const tx = {
    tenant: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        name: "Aura",
        subdomain: "aura",
        contactPhone: null,
        selfRegisteredAt: day(-9),
        smsAlertSentAt: null,
        subscription: { ...TRIAL, ...options.subscription },
        ...options.tenant,
      }),
      updateMany,
    },
    smsMessage: { aggregate: jest.fn().mockResolvedValue({ _sum: { parts: options.sent ?? TRIAL_SMS_ALERT_ABOVE + 1 } }) },
  };
  const send = jest.fn().mockResolvedValue(options.emailed ?? true);
  const service = new TrialSmsAlertService(
    { forTenant: (fn: (t: typeof tx) => unknown) => fn(tx) } as unknown as PrismaService,
    { current: { tenantId: "t1" } } as unknown as TenantContextService,
    { send } as unknown as MailService,
    { get: (key: string) => (key === "CONTACT_NOTIFY_EMAIL" ? (options.to ?? "staff@example.ge") : undefined) } as unknown as ConfigService,
  );
  return { check: (now = NOW) => service.check(now), send, updateMany };
};

// R730
describe("TrialSmsAlertService", () => {
  it("emails staff once a self-registered business passes 300 SMS in its trial", async () => {
    const { check, send, updateMany } = setup();
    await check();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: ["staff@example.ge"], kind: "sms_alert" }));
    expect(updateMany).toHaveBeenCalledWith({ where: { id: "t1", smsAlertSentAt: null }, data: { smsAlertSentAt: NOW } });
  });

  it.each([
    ["exactly 300", { sent: TRIAL_SMS_ALERT_ABOVE }],
    ["a business staff created", { tenant: { selfRegisteredAt: null } }],
    ["one staff already heard about", { tenant: { smsAlertSentAt: day(-1) } }],
    ["a paying business", { subscription: { paidThrough: day(20) } }],
    ["a trial that's over", { subscription: { trialEndsAt: day(-1) } }],
    ["nobody to tell", { to: "" }],
  ])("stays quiet for %s", async (_case, options) => {
    const { check, send } = setup(options);
    await check();
    expect(send).not.toHaveBeenCalled();
  });

  it("sends one email when another text claimed the alert first", async () => {
    const { check, send, updateMany } = setup();
    updateMany.mockResolvedValueOnce({ count: 0 });
    await check();
    expect(send).not.toHaveBeenCalled();
  });

  it("tries again when the email couldn't be sent, but not with every text", async () => {
    const { check, send, updateMany } = setup({ emailed: false });
    await check();
    expect(updateMany).toHaveBeenLastCalledWith({ where: { id: "t1" }, data: { smsAlertSentAt: null } });

    await check(new Date(NOW.getTime() + 60_000));
    expect(send).toHaveBeenCalledTimes(1);
    await check(new Date(NOW.getTime() + 11 * 60_000));
    expect(send).toHaveBeenCalledTimes(2);
  });
});
