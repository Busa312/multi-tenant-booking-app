import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { TrialSmsAlertService } from "./trial-sms-alert.service.js";

// R610: reminders are counted as their own kind
export type SmsKind = "otp" | "manage_link" | "reminder";

/**
 * R500: one row per text the provider accepted, in the sending salon's
 * context — the usage count. Nothing about the text itself is kept.
 */
@Injectable()
export class SmsLogService {
  private readonly logger = new Logger(SmsLogService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly trialAlert: TrialSmsAlertService,
  ) {}

  /** Best effort: a text that went out is never turned into a failure by its bookkeeping. */
  async record(kind: SmsKind, parts: number): Promise<void> {
    const tenantId = this.tenantContext.currentOrNull?.tenantId;
    if (!tenantId) {
      this.logger.warn(`a ${kind} text was sent outside any salon's context; not counted`);
      return;
    }
    try {
      await this.prisma.forTenant((tx) => tx.smsMessage.create({ data: { tenantId, kind, parts } }));
    } catch (error) {
      this.logger.error(`couldn't count a ${kind} text: ${(error as Error).message}`);
      return;
    }
    // R730: never awaited — a customer is waiting for this text's request, and the alert is an email to staff
    void this.trialAlert.check().catch((error: unknown) => this.logger.error(`trial text alert failed: ${(error as Error).message}`));
  }
}
