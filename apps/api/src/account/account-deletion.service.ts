import { createHash } from "node:crypto";
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcryptjs";
import type { AccountDeletionPreview, AccountDeletionRequester, AccountDeletionResponse, DeleteAccountRequest } from "@booking/shared-types";
import { PrismaService } from "../prisma/prisma.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { TenantResolverService } from "../tenant/tenant-resolver.service.js";
import { RevalidationService } from "../cms/revalidation.service.js";
import { RateLimitService } from "../rate-limit/rate-limit.service.js";
import { tooManyRequests } from "../rate-limit/rate-limit.guard.js";
import { serializeEraseAt } from "../common/serializers.js";
import { ACCOUNT_ERASE_AFTER_DAYS, erasableBefore, eraseAt, subdomainConfirmed } from "./account-deletion-rules.js";

// R330: wrong passwords on the delete form, per account.
const WRONG_PASSWORD_MAX = 5;
const WRONG_PASSWORD_WINDOW_SECONDS = 15 * 60;

/** Erasing a salon with years of bookings is one transaction; give it room. */
const ERASE_TIMEOUT_MS = 120_000;

interface SiteTenant {
  subdomain: string;
  customDomain: string | null;
  domainVerifiedAt: Date | null;
}

/**
 * R660: deleting a business account. Deleting takes it offline at once — the
 * booking site stops resolving, every login and session stops working, staff
 * devices stop getting alerts, the saved card is forgotten and nothing renews
 * — and keeps everything else for 30 days, so the platform admin can restore
 * it. Then `eraseDue` erases it for good: the invoices are copied to the
 * platform's archive first (they hold no customer data), everything else goes.
 */
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly resolver: TenantResolverService,
    private readonly revalidation: RevalidationService,
    private readonly limits: RateLimitService,
    private readonly config: ConfigService,
  ) {}

  /** What the owner is told before deleting: the bookings still to come, whose customers aren't told. */
  async preview(now = new Date()): Promise<AccountDeletionPreview> {
    const { tenantId } = this.tenantContext.current;
    const upcomingBookings = await this.prisma.forTenant((tx) =>
      tx.appointment.count({ where: { tenantId, status: "booked", startAt: { gte: now } } }),
    );
    return { upcomingBookings, eraseAfterDays: ACCOUNT_ERASE_AFTER_DAYS };
  }

  /** The owner deletes the account they're signed in to: its subdomain typed again, and their own password. */
  async deleteByOwner(userId: string, body: DeleteAccountRequest, now = new Date()): Promise<AccountDeletionResponse> {
    const { tenantId } = this.tenantContext.current;
    const found = await this.prisma.forTenant(async (tx) => ({
      tenant: await tx.tenant.findUnique({ where: { id: tenantId }, select: { subdomain: true } }),
      user: await tx.tenantUser.findFirst({ where: { id: userId, tenantId, role: "owner", isActive: true }, select: { passwordHash: true } }),
    }));
    if (!found.tenant || !found.user) throw new NotFoundException();
    if (!subdomainConfirmed(body?.subdomain, found.tenant.subdomain)) {
      throw new BadRequestException({ code: "subdomain_mismatch", message: "That isn't this account's workspace name" });
    }

    // Counted before the check, as for login (R330): a burst of guesses can't slip past.
    const key = `account-delete:${tenantId}:${createHash("sha256").update(userId).digest("hex")}`;
    const attempt = await this.limits.hit(key, WRONG_PASSWORD_MAX, WRONG_PASSWORD_WINDOW_SECONDS);
    if (!attempt.allowed) throw tooManyRequests(attempt.retryAfterSeconds);
    if (!(await bcrypt.compare(String(body?.password ?? ""), found.user.passwordHash ?? ""))) {
      // 403, not 401: the session is fine, only the password typed here is wrong.
      throw new ForbiddenException({ code: "wrong_password", message: "Wrong password" });
    }
    await this.limits.reset(key);

    return this.markDeleted("owner", now);
  }

  /** The platform admin deletes a salon, typing its subdomain again. */
  async deleteByAdmin(tenantId: string, typedSubdomain: unknown, now = new Date()): Promise<AccountDeletionResponse> {
    return this.tenantContext.runWithTenant(tenantId, async () => {
      const tenant = await this.prisma.forTenant((tx) => tx.tenant.findUnique({ where: { id: tenantId }, select: { subdomain: true } }));
      if (!tenant) throw new NotFoundException("No such salon");
      if (!subdomainConfirmed(typedSubdomain, tenant.subdomain)) {
        throw new BadRequestException("Type the salon's subdomain to confirm");
      }
      return this.markDeleted("admin", now);
    });
  }

  /**
   * The platform admin brings a deleted salon back, before it's erased. Its
   * logins work again (old sessions stay ended); the saved card stays
   * forgotten and the subscription stays cancelled — the owner adds a card.
   */
  async restore(tenantId: string): Promise<void> {
    await this.tenantContext.runWithTenant(tenantId, async () => {
      const tenant = await this.prisma.forTenant(async (tx) => {
        const { count } = await tx.tenant.updateMany({
          where: { id: tenantId, deletionRequestedAt: { not: null } },
          data: { deletionRequestedAt: null, deletionRequestedBy: null },
        });
        return count === 1 ? tx.tenant.findUnique({ where: { id: tenantId }, select: { subdomain: true, customDomain: true, domainVerifiedAt: true } }) : null;
      });
      if (!tenant) throw new BadRequestException("This salon isn't deleted (or has already been erased)");
      this.logger.log(`tenant ${tenantId} restored by the platform admin`);
      await this.refreshBookingSite(tenant);
    });
  }

  /**
   * Erases every account whose 30 days are up. Safe to run on several
   * instances at once, and against a restore: each salon is locked first and
   * erased only if it is still deleted and still due.
   */
  async eraseDue(now = new Date()): Promise<number> {
    // The tenant table has no RLS: this is the platform finding its own work, as the billing scheduler does.
    const due = await this.prisma.client.tenant.findMany({
      where: { deletionRequestedAt: { lte: erasableBefore(now) } },
      select: { id: true },
    });
    let erased = 0;
    for (const { id } of due) {
      try {
        if (await this.tenantContext.runWithTenant(id, () => this.erase(now))) erased += 1;
      } catch (error) {
        this.logger.error(`erasing tenant ${id} failed: ${(error as Error).message}`);
      }
    }
    return erased;
  }

  private async markDeleted(by: AccountDeletionRequester, now: Date): Promise<AccountDeletionResponse> {
    const { tenantId } = this.tenantContext.current;
    const { requestedAt, tenant, fresh } = await this.prisma.forTenant(async (tx) => {
      const current = await tx.tenant.findUnique({
        where: { id: tenantId },
        select: { subdomain: true, customDomain: true, domainVerifiedAt: true, deletionRequestedAt: true },
      });
      if (!current) throw new NotFoundException();
      // Deleting twice changes nothing: the first deletion's 30 days stand.
      if (current.deletionRequestedAt) return { requestedAt: current.deletionRequestedAt, tenant: current, fresh: false };

      await tx.tenant.update({ where: { id: tenantId }, data: { deletionRequestedAt: now, deletionRequestedBy: by } });
      // R320: every session of every login ends now.
      await tx.tenantUser.updateMany({ where: { tenantId }, data: { sessionVersion: { increment: 1 } } });
      // R620: no more alerts to staff devices.
      await tx.pushSubscription.deleteMany({ where: { tenantId } });
      await tx.slotHold.deleteMany({ where: { tenantId } });
      // R470: nothing renews, and the card token goes now rather than in 30 days.
      await tx.subscription.updateMany({
        where: { tenantId },
        data: { cancelAtPeriodEnd: true, rectoken: null, cardMasked: null, cardBrand: null },
      });
      return { requestedAt: now, tenant: current, fresh: true };
    });

    if (fresh) {
      this.logger.log(`tenant ${tenantId} deleted by the ${by}; erased on ${eraseAt(requestedAt).toISOString()} unless restored`);
      await this.refreshBookingSite(tenant);
    }
    return serializeEraseAt(requestedAt);
  }

  /** Erases the current tenant for good, if it is still deleted and due. True if it was. */
  private async erase(now: Date): Promise<boolean> {
    const { tenantId } = this.tenantContext.current;
    const erased = await this.prisma.forTenant(
      async (tx) => {
        // Locked, so a restore or another instance waits — then finds nothing to do.
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM tenant
          WHERE id = ${tenantId}::uuid AND deletion_requested_at <= ${erasableBefore(now)}
          FOR UPDATE`;
        if (locked.length === 0) return null;
        const tenant = await tx.tenant.findUniqueOrThrow({
          where: { id: tenantId },
          select: { name: true, subdomain: true, customDomain: true, domainVerifiedAt: true },
        });

        // The invoices outlive the salon, in the platform's archive.
        const payments = await tx.subscriptionPayment.findMany({ where: { tenantId } });
        if (payments.length > 0) {
          await tx.invoiceArchive.createMany({
            skipDuplicates: true,
            data: payments.map((payment) => ({
              id: payment.id,
              formerTenantId: tenantId,
              tenantName: tenant.name,
              tenantSubdomain: tenant.subdomain,
              orderId: payment.orderId,
              kind: payment.kind,
              planId: payment.planId,
              amount: payment.amount,
              extraTextsAmount: payment.extraTextsAmount,
              periodStart: payment.periodStart,
              periodEnd: payment.periodEnd,
              status: payment.status,
              flittPaymentId: payment.flittPaymentId,
              cardMasked: payment.cardMasked,
              failureReason: payment.failureReason,
              createdAt: payment.createdAt,
              settledAt: payment.settledAt,
            })),
          });
        }

        // Children that RESTRICT first (appointment → visit, location, service), then the
        // tenant: every other table goes with it (ON DELETE CASCADE).
        await tx.appointmentService.deleteMany({ where: { tenantId } });
        await tx.appointment.deleteMany({ where: { tenantId } });
        await tx.visit.deleteMany({ where: { tenantId } });
        await tx.tenant.delete({ where: { id: tenantId } });
        return { tenant, invoices: payments.length };
      },
      { timeoutMs: ERASE_TIMEOUT_MS },
    );
    if (!erased) return false;

    this.logger.log(`tenant ${tenantId} (${erased.tenant.subdomain}) erased; ${erased.invoices} invoices archived`);
    await this.refreshBookingSite(erased.tenant);
    return true;
  }

  /**
   * The booking site follows at once instead of within the cache's lifetime:
   * the host → tenant cache forgets the salon, and the public site's cached
   * pages are dropped. Best effort, like every revalidation.
   */
  private async refreshBookingSite(tenant: SiteTenant): Promise<void> {
    const baseDomain = this.config.get<string>("PUBLIC_SITE_BASE_DOMAIN");
    const hosts = [baseDomain ? `${tenant.subdomain}.${baseDomain}` : null, tenant.customDomain && tenant.domainVerifiedAt ? tenant.customDomain : null];
    for (const host of hosts) {
      if (!host) continue;
      await this.resolver.invalidate(host).catch((error: unknown) => this.logger.warn(`couldn't drop ${host} from the host cache: ${String(error)}`));
    }
    await this.revalidation.revalidateTenant({
      subdomain: tenant.subdomain,
      customDomain: tenant.customDomain,
      domainVerifiedAt: tenant.domainVerifiedAt?.toISOString() ?? null,
    });
  }
}
