import type { ConfigService } from "@nestjs/config";
import type { PrismaClient } from "../../generated/prisma/index.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { asTenant, createTenant, dropTenant, ownerClient, type TenantFixture } from "../testing/integration-fixtures.js";
import type { MailService } from "./mail.service.js";
import { TRIAL_SMS_ALERT_ABOVE, TrialSmsAlertService } from "./trial-sms-alert.service.js";

/**
 * R730 against the real database, as the RLS-bound runtime role: the alert
 * counts one business's own texts, and goes out once however many texts are
 * sent at the same moment.
 */
describe("trial text alert (integration)", () => {
  let owner: PrismaClient;
  let prisma: PrismaService;
  let context: TenantContextService;
  let alerts: TrialSmsAlertService;
  let busy: TenantFixture;
  let quiet: TenantFixture;
  const send = jest.fn().mockResolvedValue(true);

  beforeAll(async () => {
    owner = ownerClient();
    context = new TenantContextService();
    prisma = new PrismaService(context);
    await prisma.onModuleInit();
    const config = { get: (key: string) => (key === "CONTACT_NOTIFY_EMAIL" ? "staff@example.ge" : undefined) };
    alerts = new TrialSmsAlertService(prisma, context, { send } as unknown as MailService, config as unknown as ConfigService);
    [busy, quiet] = await Promise.all([createTenant(owner, "sms-busy"), createTenant(owner, "sms-quiet")]);
    for (const { tenantId } of [busy, quiet]) {
      await owner.tenant.update({ where: { id: tenantId }, data: { selfRegisteredAt: new Date() } });
      const trialEndsAt = new Date(Date.now() + 5 * 86_400_000);
      await owner.subscription.upsert({ where: { tenantId }, create: { tenantId, planId: "early", trialEndsAt }, update: { trialEndsAt, free: false, paidThrough: null } });
    }
    await owner.smsMessage.createMany({ data: Array.from({ length: TRIAL_SMS_ALERT_ABOVE + 1 }, () => ({ tenantId: busy.tenantId, kind: "otp", parts: 1 })) });
  });

  afterAll(async () => {
    await Promise.all([busy, quiet].map(({ tenantId }) => dropTenant(owner, tenantId)));
    await prisma.onModuleDestroy();
    await owner.$disconnect();
  });

  it("emails staff once about the business that passed 300, and never about its neighbour", async () => {
    await asTenant(context, quiet.tenantId, () => alerts.check());
    expect(send).not.toHaveBeenCalled();

    await asTenant(context, busy.tenantId, () => Promise.all([alerts.check(), alerts.check(), alerts.check()]));
    await asTenant(context, busy.tenantId, () => alerts.check());
    expect(send).toHaveBeenCalledTimes(1);
  });
});
