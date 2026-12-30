import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { deriveStatus } from "../billing/subscription-status.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { smsAlertEmail } from "./mail-templates.js";
import { MailService } from "./mail.service.js";
import { adminPageUrl, notifyAddresses } from "./staff-addresses.js";

/** SMS (billed parts) a self-registered business may send in its trial before staff hear about it. */
export const TRIAL_SMS_ALERT_ABOVE = 300;

/** After an email that couldn't be sent: not one more try with every text while the provider is down. */
const RETRY_AFTER_MS = 10 * 60_000;

/**
 * R730: texts are never capped (R500), so a business nobody at the platform has
 * spoken to could run up a bill unseen. Past the threshold staff get one email,
 * and decide. Nothing changes for the business.
 */
@Injectable()
export class TrialSmsAlertService {
  /** Businesses whose alert couldn't be emailed, and when to try again. Per process: a restart just tries sooner. */
  private readonly retryAt = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  /** Called after each counted text, in the sending business's context. */
  async check(now = new Date()): Promise<void> {
    const to = notifyAddresses(this.config.get<string>("CONTACT_NOTIFY_EMAIL"));
    if (to.length === 0) return;
    const { tenantId } = this.tenantContext.current;
    if ((this.retryAt.get(tenantId) ?? 0) > now.getTime()) return;

    const due = await this.prisma.forTenant(async (tx) => {
      const tenant = await tx.tenant.findUniqueOrThrow({
        where: { id: tenantId },
        select: {
          name: true,
          subdomain: true,
          contactPhone: true,
          selfRegisteredAt: true,
          smsAlertSentAt: true,
          subscription: { select: { free: true, trialEndsAt: true, paidThrough: true, cancelAtPeriodEnd: true } },
        },
      });
      if (!tenant.selfRegisteredAt || tenant.smsAlertSentAt || !tenant.subscription) return null;
      if (deriveStatus(tenant.subscription, now, 0).status !== "trial") return null;

      // Still in its first trial, so everything it ever sent was sent in it.
      const { _sum } = await tx.smsMessage.aggregate({ where: { tenantId }, _sum: { parts: true } });
      const sent = _sum.parts ?? 0;
      if (sent <= TRIAL_SMS_ALERT_ABOVE) return null;

      // Claimed before sending: two texts going out at once make one email.
      const { count } = await tx.tenant.updateMany({ where: { id: tenantId, smsAlertSentAt: null }, data: { smsAlertSentAt: now } });
      return count === 1 ? { tenant, sent } : null;
    });
    if (!due) return;

    const emailed = await this.mail.send({
      to,
      kind: "sms_alert",
      content: smsAlertEmail({
        name: due.tenant.name,
        subdomain: due.tenant.subdomain,
        phone: due.tenant.contactPhone,
        sent: due.sent,
        adminUrl: adminPageUrl(this.config.get<string>("API_PUBLIC_URL")),
      }),
    });
    this.retryAt.delete(tenantId);
    // Not sent: a text sent a while from now tries again.
    if (!emailed) {
      this.retryAt.set(tenantId, now.getTime() + RETRY_AFTER_MS);
      await this.prisma.forTenant((tx) => tx.tenant.updateMany({ where: { id: tenantId }, data: { smsAlertSentAt: null } }));
    }
  }
}
