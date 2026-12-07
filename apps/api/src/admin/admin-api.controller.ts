import { BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Post, Req, Res, StreamableFile, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiExcludeController } from "@nestjs/swagger";
import type { FastifyReply } from "fastify";
import type {
  AccountDeletionResponse,
  AdminContactRequest,
  AdminDeleteTenantRequest,
  AdminCreatePlanRequest,
  AdminImportBookingsRequest,
  AdminImportBookingsResponse,
  AdminLoginRequest,
  AdminLoginResponse,
  AdminMfaRequest,
  AdminMfaResponse,
  AdminMfaStatus,
  AdminPlan,
  AdminRecoveryCodesRequest,
  AdminRecoveryCodesResponse,
  AdminSession,
  AdminTenantSummary,
  AdminUpdateContactRequest,
  AdminUpdatePlanRequest,
  AdminUpdateSubscriptionRequest,
  OnboardTenantRequest,
  OnboardTenantResponse,
  OwnerSetupLink,
} from "@booking/shared-types";
import { RateLimit } from "../rate-limit/rate-limit.decorator.js";
import { OnboardingService } from "../internal/onboarding.service.js";
import { OwnerSetupLinkService } from "../internal/owner-setup-link.service.js";
import { BillingService } from "../billing/billing.service.js";
import { BookingImportService } from "../booking-import/booking-import.service.js";
import { PlanCatalog } from "../billing/plan-catalog.service.js";
import { PLAN_ID } from "../billing/plans.js";
import { ContactService } from "../contact/contact.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { AccountDeletionService } from "../account/account-deletion.service.js";
import { AdminAuthService } from "./admin-auth.service.js";
import {
  ADMIN_COOKIE,
  ADMIN_MFA_COOKIE,
  adminCookieConfig,
  clearAdminCookie,
  clearAdminMfaCookie,
  setAdminCookie,
  setAdminMfaCookie,
  type AdminCookieConfig,
} from "./admin-cookie.js";
import { AdminSessionGuard, type AdminRequest } from "./admin-session.guard.js";

// R330: per address. Generous for a person, tight for a script.
const LIMIT_READ = { max: 120, windowSeconds: 60 };

/**
 * R430: what the admin page calls. Same origin as the page, so no CORS; the
 * global CsrfGuard covers /admin writes too. Kept out of the public Swagger
 * map: it is staff tooling, not API surface.
 */
@ApiExcludeController()
@Controller("admin/api")
export class AdminApiController {
  private readonly cookie: AdminCookieConfig;

  constructor(
    private readonly auth: AdminAuthService,
    private readonly onboarding: OnboardingService,
    private readonly billing: BillingService,
    private readonly plans: PlanCatalog,
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly setupLinks: OwnerSetupLinkService,
    private readonly contact: ContactService,
    private readonly bookingImport: BookingImportService,
    private readonly deletion: AccountDeletionService,
    config: ConfigService,
  ) {
    this.cookie = adminCookieConfig((key) => config.get<string>(key));
  }

  @Post("login")
  @HttpCode(200)
  @RateLimit({ name: "admin-login", max: 10, windowSeconds: 15 * 60 })
  async login(@Body() body: AdminLoginRequest, @Res({ passthrough: true }) reply: FastifyReply): Promise<AdminLoginResponse> {
    // R670: the password opens the second step only; no session yet.
    const { challengeToken, expiresAt, next } = await this.auth.login(body);
    setAdminMfaCookie(reply, challengeToken, expiresAt, this.cookie);
    return next;
  }

  // R670: the code from the authenticator app (or a recovery code) turns the challenge into a session
  @Post("login/mfa")
  @HttpCode(200)
  @RateLimit({ name: "admin-mfa", max: 10, windowSeconds: 15 * 60 })
  async loginMfa(
    @Body() body: AdminMfaRequest,
    @Req() request: AdminRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AdminMfaResponse> {
    const { token, session, result } = await this.auth.completeMfa(request.cookies?.[ADMIN_MFA_COOKIE], body?.code);
    clearAdminMfaCookie(reply, this.cookie);
    setAdminCookie(reply, token, new Date(session.expiresAt), this.cookie);
    return { session, ...result };
  }

  @Get("mfa")
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-read", ...LIMIT_READ })
  async mfaStatus(): Promise<AdminMfaStatus> {
    const status = await this.auth.mfaStatus();
    // A signed-in admin has passed the second step, so it is set up.
    if (!status) throw new NotFoundException("Two-step sign-in isn't set up");
    return status;
  }

  // R670: a new set of recovery codes; the old ones stop working
  @Post("mfa/recovery-codes")
  @HttpCode(200)
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-mfa", max: 10, windowSeconds: 15 * 60 })
  async regenerateRecoveryCodes(@Body() body: AdminRecoveryCodesRequest): Promise<AdminRecoveryCodesResponse> {
    return { recoveryCodes: await this.auth.regenerateRecoveryCodes(body?.code) };
  }

  @Post("logout")
  @HttpCode(204)
  @RateLimit({ name: "admin-read", ...LIMIT_READ })
  async logout(@Req() request: AdminRequest, @Res({ passthrough: true }) reply: FastifyReply): Promise<void> {
    await this.auth.logout(request.cookies?.[ADMIN_COOKIE]);
    clearAdminCookie(reply, this.cookie);
  }

  @Get("session")
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-read", ...LIMIT_READ })
  session(@Req() request: AdminRequest): AdminSession | undefined {
    return request.adminSession;
  }

  @Get("tenants")
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-read", ...LIMIT_READ })
  async listTenants(): Promise<AdminTenantSummary[]> {
    const tenants = await this.onboarding.listTenants();
    // R480: each salon's subscription is read in that salon's own context (RLS).
    const summaries: AdminTenantSummary[] = [];
    for (const tenant of tenants) {
      summaries.push({ ...tenant, subscription: await this.tenantContext.runWithTenant(tenant.id, () => this.billing.adminSummary()) });
    }
    return summaries;
  }

  // R430/R480: free use for a pilot salon, or free time
  @Post("tenants/:id/subscription")
  @HttpCode(200)
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-write", max: 120, windowSeconds: 60 * 60 })
  async updateSubscription(
    @Param("id") id: string,
    @Body() body: AdminUpdateSubscriptionRequest,
  ): Promise<AdminTenantSummary["subscription"]> {
    await this.assertTenant(id);
    return this.tenantContext.runWithTenant(id, () => this.billing.adminUpdate(body));
  }

  // R650: a salon's upcoming bookings from a spreadsheet — its own template first
  @Get("tenants/:id/import-template")
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-read", ...LIMIT_READ })
  async importTemplate(@Param("id") id: string): Promise<StreamableFile> {
    await this.assertTenant(id);
    const { fileName, file } = await this.tenantContext.runWithTenant(id, () => this.bookingImport.template());
    return new StreamableFile(file, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      disposition: `attachment; filename="${fileName}"`,
    });
  }

  // R650: checked (commit false: tried, then rolled back) and then imported
  @Post("tenants/:id/import")
  @HttpCode(200)
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-import", max: 60, windowSeconds: 60 * 60 })
  async importBookings(@Param("id") id: string, @Body() body: AdminImportBookingsRequest): Promise<AdminImportBookingsResponse> {
    await this.assertTenant(id);
    return this.tenantContext.runWithTenant(id, () => this.bookingImport.run(body));
  }

  // R660: deleting a salon as its owner would — offline now, erased in 30 days
  @Post("tenants/:id/delete")
  @HttpCode(200)
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-write", max: 120, windowSeconds: 60 * 60 })
  async deleteTenant(@Param("id") id: string, @Body() body: AdminDeleteTenantRequest): Promise<AccountDeletionResponse> {
    await this.assertTenant(id);
    return this.deletion.deleteByAdmin(id, body?.subdomain);
  }

  // R660: a deleted salon back, before it is erased
  @Post("tenants/:id/restore")
  @HttpCode(204)
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-write", max: 120, windowSeconds: 60 * 60 })
  async restoreTenant(@Param("id") id: string): Promise<void> {
    await this.assertTenant(id, { allowDeleted: true });
    await this.deletion.restore(id);
  }

  /**
   * The tenant table has no RLS: this is the platform checking the salon
   * exists. R660: a deleted salon takes nothing but a restore.
   */
  private async assertTenant(id: string, { allowDeleted = false } = {}): Promise<void> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) throw new BadRequestException("Invalid salon id");
    const tenant = await this.prisma.client.tenant.findUnique({ where: { id }, select: { deletionRequestedAt: true } });
    if (!tenant) throw new NotFoundException("No such salon");
    if (tenant.deletionRequestedAt && !allowDeleted) throw new BadRequestException("This salon was deleted. Restore it first.");
  }

  // R550: the plans, edited without a deploy
  @Get("plans")
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-read", ...LIMIT_READ })
  listPlans(): Promise<AdminPlan[]> {
    return this.plans.list();
  }

  @Post("plans/:id")
  @HttpCode(200)
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-write", max: 120, windowSeconds: 60 * 60 })
  updatePlan(@Param("id") id: string, @Body() body: AdminUpdatePlanRequest): Promise<AdminPlan> {
    if (!PLAN_ID.test(id)) throw new BadRequestException("Invalid plan id");
    return this.plans.update(id, body);
  }

  @Post("plans")
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-write", max: 120, windowSeconds: 60 * 60 })
  createPlan(@Body() body: AdminCreatePlanRequest): Promise<AdminPlan> {
    return this.plans.create(body);
  }

  // R550: only a plan no salon has ever used; the catalog says why otherwise.
  @Delete("plans/:id")
  @HttpCode(204)
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-write", max: 120, windowSeconds: 60 * 60 })
  async deletePlan(@Param("id") id: string): Promise<void> {
    if (!PLAN_ID.test(id)) throw new BadRequestException("Invalid plan id");
    await this.plans.remove(id);
  }

  // R580: requests from the marketing site's contact page
  @Get("contact-requests")
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-read", ...LIMIT_READ })
  listContactRequests(): Promise<AdminContactRequest[]> {
    return this.contact.list();
  }

  @Post("contact-requests/:id")
  @HttpCode(200)
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-write", max: 120, windowSeconds: 60 * 60 })
  updateContactRequest(@Param("id") id: string, @Body() body: AdminUpdateContactRequest): Promise<AdminContactRequest> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) throw new BadRequestException("Invalid request id");
    if (typeof body?.handled !== "boolean") throw new BadRequestException("handled must be true or false");
    return this.contact.setHandled(id, body.handled);
  }

  @Post("tenants")
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-onboard", max: 60, windowSeconds: 60 * 60 })
  createTenant(@Body() body: OnboardTenantRequest): Promise<OnboardTenantResponse> {
    return this.onboarding.onboardTenant(body);
  }

  // R430: a fresh set-password link for a salon's owner — an expired or lost
  // one, or a forgotten password when the owner can't use "Forgot password".
  @Post("tenants/:id/owner-link")
  @HttpCode(200)
  @UseGuards(AdminSessionGuard)
  @RateLimit({ name: "admin-write", max: 120, windowSeconds: 60 * 60 })
  async sendOwnerLink(@Param("id") id: string): Promise<OwnerSetupLink> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) throw new BadRequestException("Invalid salon id");
    // The tenant table has no RLS: this is the platform checking the salon exists.
    const tenant = await this.prisma.client.tenant.findUnique({ where: { id }, select: { id: true } });
    if (!tenant) throw new NotFoundException("No such salon");
    return this.tenantContext.runWithTenant(id, () => this.setupLinks.sendFresh());
  }
}
