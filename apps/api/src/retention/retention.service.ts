import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { anonymizedCustomer, bookingDetailsCutoff, invoiceCutoff } from "./retention-rules.js";

export interface RetentionPass {
  anonymizedBookings: number;
  deletedInvoices: number;
  deletedArchivedInvoices: number;
}

/**
 * R680: what the platform stops keeping. Two years after a booking starts,
 * its customer's details are removed (the booking stays, nameless); invoices
 * go six full years after the year they were issued — a live business's and
 * an erased one's archived copies alike. Each business is handled in its own
 * context (RLS); the archive is the platform's own table.
 */
@Injectable()
export class RetentionService {
  private readonly logger = new Logger(RetentionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async run(now = new Date()): Promise<RetentionPass> {
    const bookingsBefore = bookingDetailsCutoff(now);
    const invoicesBefore = invoiceCutoff(now);
    const pass: RetentionPass = { anonymizedBookings: 0, deletedInvoices: 0, deletedArchivedInvoices: 0 };

    // The tenant table has no RLS: this is the platform finding its own work, as the billing scheduler does.
    const tenants = await this.prisma.client.tenant.findMany({ select: { id: true } });
    for (const { id: tenantId } of tenants) {
      try {
        const done = await this.tenantContext.runWithTenant(tenantId, () =>
          this.prisma.forTenant(async (tx) => {
            const anonymized = await tx.appointment.updateMany({
              where: { tenantId, startAt: { lt: bookingsBefore }, anonymizedAt: null },
              data: anonymizedCustomer(now),
            });
            const invoices = await tx.subscriptionPayment.deleteMany({ where: { tenantId, createdAt: { lt: invoicesBefore } } });
            return { anonymized: anonymized.count, invoices: invoices.count };
          }),
        );
        pass.anonymizedBookings += done.anonymized;
        pass.deletedInvoices += done.invoices;
      } catch (error) {
        this.logger.error(`retention for tenant ${tenantId} failed: ${(error as Error).message}`);
      }
    }

    // The archive belongs to no business (R660): the platform's own table, like contact_request.
    const archived = await this.prisma.client.invoiceArchive.deleteMany({ where: { createdAt: { lt: invoicesBefore } } });
    pass.deletedArchivedInvoices = archived.count;

    if (pass.anonymizedBookings || pass.deletedInvoices || pass.deletedArchivedInvoices) {
      this.logger.log(
        `retention: ${pass.anonymizedBookings} bookings anonymized, ${pass.deletedInvoices} invoices and ${pass.deletedArchivedInvoices} archived invoices deleted`,
      );
    }
    return pass;
  }
}
