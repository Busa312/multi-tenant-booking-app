import { randomBytes } from "crypto";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOkResponse, ApiParam, ApiTags } from "@nestjs/swagger";
import * as bcrypt from "bcryptjs";
import type {
  CmsLoginStatus,
  CreateProfessionalRequest,
  InviteProfessionalRequest,
  InviteProfessionalResponse,
  ProfessionalSummary,
  SetProfessionalLoginRequest,
  UpcomingAppointmentCountResponse,
  UpdateProfessionalRequest,
} from "@booking/shared-types";
import { Prisma } from "../../generated/prisma/index.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import { RolesGuard } from "../auth/guards/roles.guard.js";
import { Roles } from "../auth/decorators/roles.decorator.js";
import { issueInviteToken } from "../auth/invite-token.js";
import { normalizeLoginEmail } from "../common/login-email.js";
import { serializeAutoTranslated, serializeProfessional } from "../common/serializers.js";
import { enabledLocalesOf, validateAutoTranslated, validateLocalizedText } from "../common/i18n-validation.js";
import {
  CreateProfessionalRequestDto,
  InviteProfessionalRequestDto,
  SetProfessionalLoginRequestDto,
  ProfessionalSummaryDto,
  UpdateProfessionalRequestDto,
} from "../common/dto.js";


const PROFESSIONAL_SUMMARY_INCLUDE = {
  serviceProfessionals: true,
  tenantUser: true,
  _count: { select: { appointments: true } },
} satisfies Prisma.ProfessionalInclude;

type ProfessionalWithRelations = Prisma.ProfessionalGetPayload<{ include: typeof PROFESSIONAL_SUMMARY_INCLUDE }>;

function toSummary(p: ProfessionalWithRelations): ProfessionalSummary {
  const cmsLoginStatus: CmsLoginStatus = !p.tenantUser ? "none" : p.tenantUser.inviteTokenHash ? "invited" : "active";
  return {
    ...serializeProfessional(p),
    autoTranslated: serializeAutoTranslated(p.autoTranslated),
    serviceIds: p.serviceProfessionals.map((sp) => sp.serviceId),
    cmsLoginStatus,
    cmsLoginActive: p.tenantUser?.isActive ?? null,
    hasAppointmentHistory: p._count.appointments > 0,
  };
}

@ApiTags("cms-professionals")
@ApiBearerAuth()
@Controller("cms/professionals")
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProfessionalsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  @Get()
  @ApiOkResponse({ type: [ProfessionalSummaryDto] })
  async list(): Promise<ProfessionalSummary[]> {
    const { tenantId } = this.tenantContext.current;
    const professionals = await this.prisma.forTenant((tx) =>
      tx.professional.findMany({
        where: { tenantId },
        include: PROFESSIONAL_SUMMARY_INCLUDE,
      }),
    );
    return professionals.map(toSummary);
  }

  @Post()
  @Roles("owner")
  @ApiBody({ type: CreateProfessionalRequestDto })
  @ApiOkResponse({ type: ProfessionalSummaryDto })
  async create(@Body() body: CreateProfessionalRequest): Promise<ProfessionalSummary> {
    const { tenantId } = this.tenantContext.current;
    const professional = await this.prisma.forTenant(async (tx) => {
      await this.assertLocation(tx, tenantId, body.locationId);
      const locales = await this.enabledLocales(tx, tenantId);
      return tx.professional.create({
        data: {
          tenantId,
          name: body.name,
          nameI18n: validateLocalizedText(body.nameI18n, "nameI18n", locales),
          // R700
          autoTranslated: validateAutoTranslated(body.autoTranslated, ["name"], locales),
          // R180: null (the default) means they work at every location

          locationId: body.locationId ?? null,
          serviceProfessionals: {
            create: (body.serviceIds ?? []).map((serviceId) => ({ tenantId, serviceId })),
          },
        },
        include: PROFESSIONAL_SUMMARY_INCLUDE,
      });
    });
    return toSummary(professional);
  }

  // R40: serviceIds (when provided) fully replaces this professional's

  @Patch(":id")
  @Roles("owner")
  @ApiParam({ name: "id" })
  @ApiBody({ type: UpdateProfessionalRequestDto })
  @ApiOkResponse({ type: ProfessionalSummaryDto })
  async update(@Param("id") id: string, @Body() body: UpdateProfessionalRequest): Promise<ProfessionalSummary> {
    const { tenantId } = this.tenantContext.current;
    const { serviceIds, locationId, nameI18n, autoTranslated, ...rest } = body;

    const professional = await this.prisma.forTenant(async (tx) => {
      const translations: Prisma.ProfessionalUncheckedUpdateInput = {};
      if (nameI18n !== undefined || autoTranslated !== undefined) {
        const locales = await this.enabledLocales(tx, tenantId);
        if (nameI18n !== undefined) translations.nameI18n = validateLocalizedText(nameI18n, "nameI18n", locales);
        // R700
        translations.autoTranslated = validateAutoTranslated(autoTranslated, ["name"], locales);
      }
      if (locationId !== undefined) {
        await this.assertLocation(tx, tenantId, locationId);
      }
      if (serviceIds !== undefined) {
        await tx.serviceProfessional.deleteMany({ where: { tenantId, professionalId: id } });
        if (serviceIds.length > 0) {
          await tx.serviceProfessional.createMany({
            data: serviceIds.map((serviceId) => ({ tenantId, professionalId: id, serviceId })),
          });
        }
      }
      return tx.professional.update({
        where: { id, tenantId },
        // R180: back to working

        data: { ...rest, ...translations, ...(locationId !== undefined ? { locationId } : {}) },
        include: PROFESSIONAL_SUMMARY_INCLUDE,
      });
    });

    return toSummary(professional);
  }

  // R150: checked here rather than left to the foreign key
  // R160: the tenant's content locales, first entry being the default one.
  private async enabledLocales(tx: Prisma.TransactionClient, tenantId: string): Promise<string[]> {
    const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { configJson: true } });
    return enabledLocalesOf(tenant.configJson);
  }

  private async assertLocation(
    tx: Prisma.TransactionClient,
    tenantId: string,
    locationId: string | null | undefined,
  ): Promise<void> {
    if (!locationId) {
      return;
    }
    const location = await tx.location.findFirst({ where: { id: locationId, tenantId }, select: { id: true } });
    if (!location) {
      throw new NotFoundException("Location not found");
    }
  }

  // R80: hard delete only when this professional has never had any

  @Delete(":id")
  @Roles("owner")
  @ApiParam({ name: "id" })
  async remove(@Param("id") id: string): Promise<void> {
    const { tenantId } = this.tenantContext.current;
    await this.prisma.forTenant(async (tx) => {
      const appointmentCount = await tx.appointment.count({ where: { tenantId, professionalId: id } });
      if (appointmentCount > 0) {
        throw new ConflictException(
          "This professional has appointment history and can only be deactivated, not deleted",
        );
      }
      await tx.professional.delete({ where: { id, tenantId } });
    });
  }

  // R70: lets the CMS show "N upcoming appointments" in the deactivation

  @Get(":id/upcoming-count")
  @Roles("owner")
  @ApiParam({ name: "id" })
  @ApiOkResponse({ type: Number })
  async upcomingCount(@Param("id") id: string): Promise<UpcomingAppointmentCountResponse> {
    const { tenantId } = this.tenantContext.current;
    const count = await this.prisma.forTenant((tx) =>
      tx.appointment.count({
        where: { tenantId, professionalId: id, status: "booked", startAt: { gte: new Date() } },
      }),
    );
    return { count };
  }

  // R320: the owner turns a professional's login off — every session of it
  // ends at once (its session version moves on) and it can't sign in — or back
  // on. The professional, their calendar and their bookings are untouched.
  @Patch(":id/login")
  @Roles("owner")
  @ApiParam({ name: "id" })
  @ApiBody({ type: SetProfessionalLoginRequestDto })
  @ApiOkResponse({ type: ProfessionalSummaryDto })
  async setLogin(@Param("id") id: string, @Body() body: SetProfessionalLoginRequest): Promise<ProfessionalSummary> {
    if (typeof body?.active !== "boolean") throw new BadRequestException("active must be true or false");
    const { tenantId } = this.tenantContext.current;
    const professional = await this.prisma.forTenant(async (tx) => {
      const login = await tx.tenantUser.findFirst({ where: { tenantId, professionalId: id, role: "professional" } });
      if (!login) throw new NotFoundException("This professional has no CMS login");
      if (login.isActive !== body.active) {
        await tx.tenantUser.update({
          where: { id: login.id },
          data: body.active ? { isActive: true } : { isActive: false, sessionVersion: { increment: 1 } },
        });
        // R620: a login that's off gets no booking alerts on its devices.
        if (!body.active) await tx.pushSubscription.deleteMany({ where: { tenantId, tenantUserId: login.id } });
      }
      return tx.professional.findUniqueOrThrow({ where: { id, tenantId }, include: PROFESSIONAL_SUMMARY_INCLUDE });
    });
    return toSummary(professional);
  }

  // R50: creates the TenantUser (role "professional") with a hashed

  @Post(":id/invite")
  @Roles("owner")
  @ApiParam({ name: "id" })
  @ApiBody({ type: InviteProfessionalRequestDto })
  async invite(
    @Param("id") id: string,
    @Body() body: InviteProfessionalRequest,
  ): Promise<InviteProfessionalResponse> {
    const { tenantId } = this.tenantContext.current;
    // R710: stored the way signing in looks it up
    const email = normalizeLoginEmail(body.email);
    if (!email) throw new BadRequestException("email is required");
    const { token, hash: tokenHash, expiresAt } = issueInviteToken();
    const placeholderPasswordHash = await bcrypt.hash(randomBytes(16).toString("hex"), 10);

    try {
      const user = await this.prisma.forTenant(async (tx) => {
        const professional = await tx.professional.findUniqueOrThrow({ where: { id, tenantId } });
        const existing = await tx.tenantUser.findUnique({ where: { professionalId: professional.id } });
        if (existing) {
          throw new ConflictException("This professional already has a CMS login");
        }

        return tx.tenantUser.create({
          data: {
            tenantId,
            professionalId: professional.id,
            email,
            passwordHash: placeholderPasswordHash,
            role: "professional",
            inviteTokenHash: tokenHash,
            inviteTokenExpiresAt: expiresAt,
          },
        });
      });

      return { tenantId, tenantUserId: user.id, email: user.email, token, expiresAt: expiresAt.toISOString() };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new ConflictException(`Email "${email}" is already in use for this tenant`);
      }
      throw err;
    }
  }
}
