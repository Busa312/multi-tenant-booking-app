import { BadRequestException, Body, Controller, Get, Patch, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import type {
  AutoTranslated,
  LocalizedText,
  Tenant,
  TenantColors,
  TenantConfig,
  UpdateTenantBookingRulesRequest,
  UpdateTenantCopyRequest,
  UpdateTenantLocalesRequest,
} from "@booking/shared-types";
import { Prisma } from "../../generated/prisma/index.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import { RolesGuard } from "../auth/guards/roles.guard.js";
import { Roles } from "../auth/decorators/roles.decorator.js";
import { serializeTenant } from "../common/serializers.js";
import {
  TenantDto,
  UpdateTenantBookingRulesRequestDto,
  UpdateTenantColorsRequestDto,
  UpdateTenantConfigRequestDto,
  UpdateTenantCopyRequestDto,
  UpdateTenantLocalesRequestDto,
} from "../common/dto.js";
import { enabledLocalesOf, validateAutoTranslated, validateLocalizedText, SUPPORTED_CONTENT_LOCALES } from "../common/i18n-validation.js";
import { RevalidationService } from "./revalidation.service.js";
import { isValidColor } from "./color-validation.js";
import {
  BOOKING_ADVANCE_OPTIONS,
  BOOKING_NOTICE_OPTIONS,
  CHANGE_CUTOFF_OPTIONS,
  REMINDER_HOURS_OPTIONS,
  TRAVEL_BUFFER_OPTIONS,
  VISIT_GAP_OPTIONS,
  noticeFitsAdvance,
} from "../booking/booking-rules.js";

const COPY_TITLE_MAX = 70;
const COPY_DESCRIPTION_MAX = 200;

type TenantCopy = NonNullable<TenantConfig["copy"]>;

function assign<K extends keyof TenantCopy>(copy: TenantCopy, key: K, value: TenantCopy[K] | undefined): void {
  if (value === undefined) {
    delete copy[key];
  } else {
    copy[key] = value;
  }
}

function asLocalizedText(value: unknown): LocalizedText | undefined {
  return value === Prisma.DbNull || value === null || value === undefined ? undefined : (value as LocalizedText);
}

function stripCopy(config: TenantConfig): TenantConfig {
  const { copy: _copy, ...rest } = config;
  return rest;
}

@ApiTags("cms-tenant")
@ApiBearerAuth()
@Controller("cms/tenant")
@UseGuards(JwtAuthGuard, RolesGuard)
export class TenantController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly revalidation: RevalidationService,
  ) {}

  @Get()
  @ApiOkResponse({ type: TenantDto })
  async getTenant(): Promise<Tenant> {
    const { tenantId } = this.tenantContext.current;
    const tenant = await this.prisma.forTenant((tx) => tx.tenant.findUniqueOrThrow({ where: { id: tenantId } }));
    return serializeTenant(tenant);
  }

  @Patch("config")
  @Roles("owner")
  @ApiBody({ type: UpdateTenantConfigRequestDto })
  @ApiOkResponse({ type: TenantDto })
  async updateConfig(@Body("configJson") configJson: unknown): Promise<Tenant> {
    if (!configJson || typeof configJson !== "object" || Array.isArray(configJson)) {
      throw new BadRequestException("configJson must be an object");
    }
    const next = configJson as TenantConfig;
    if (next.colors !== undefined) {
      this.validateColors(next.colors);
    }

    const { tenantId } = this.tenantContext.current;

    return this.mutateConfig(tenantId, (current) => ({ ...current, ...next }));
  }

  @Patch("colors")
  @Roles("owner")
  @ApiBody({ type: UpdateTenantColorsRequestDto })
  @ApiOkResponse({ type: TenantDto })
  async updateColors(@Body("colors") colors: unknown): Promise<Tenant> {
    this.validateColors(colors);
    const { tenantId } = this.tenantContext.current;

    return this.mutateConfig(tenantId, (current) => ({
      ...current,
      colors: { ...current.colors, ...(colors as TenantColors) },
    }));
  }

  // R170: the public site's title and description
  /**
   * R160: which languages the public site publishes in.
   *
   * The tenant's *default* locale — the first entry, and the one every plain
   * `name`/`description` column holds — is pinned. Dropping it would leave the
   * stored text labelled as a language it isn't written in: `localized()` falls
   * back to the plain column for any missing translation, so removing "en" from
   * a tenant whose columns hold English would serve English text as Georgian.
   * Switching the default is a data migration, not a settings toggle.
   */
  @Patch("locales")
  @Roles("owner")
  @ApiBody({ type: UpdateTenantLocalesRequestDto })
  @ApiOkResponse({ type: TenantDto })
  async updateLocales(@Body() body: UpdateTenantLocalesRequest): Promise<Tenant> {
    const requested = Array.isArray(body?.enabledLocales) ? body.enabledLocales : null;
    if (!requested) {
      throw new BadRequestException("enabledLocales must be an array");
    }

    const unsupported = requested.filter((locale) => !SUPPORTED_CONTENT_LOCALES.includes(locale));
    if (unsupported.length > 0) {
      throw new BadRequestException(`Unsupported locale(s): ${unsupported.join(", ")}`);
    }
    if (requested.length === 0) {
      throw new BadRequestException("At least one language must stay enabled");
    }

    const { tenantId } = this.tenantContext.current;
    return this.mutateConfig(tenantId, (current) => {
      const defaultLocale = enabledLocalesOf(current)[0] as string;
      if (!requested.includes(defaultLocale)) {
        throw new BadRequestException(
          `"${defaultLocale}" is this site's main language and can't be turned off`,
        );
      }
      // Kept first whatever order the client sent, so the default never moves.
      const ordered = [defaultLocale, ...SUPPORTED_CONTENT_LOCALES.filter(
        (locale) => locale !== defaultLocale && requested.includes(locale),
      )];
      return { ...current, enabledLocales: ordered };
    });
  }

  /**
   * The online booking rules: R220 (the longest idle gap between two segments
   * of a visit), R280–R300 (notice, horizon, change cutoff), R440 (whether
   * customers pick a professional) and R610 (when the reminder text goes out). Only the offered values are accepted — the
   * database CHECKs are the backstop, this is the contract.
   */
  @Patch("booking-rules")
  @Roles("owner")
  @ApiBody({ type: UpdateTenantBookingRulesRequestDto })
  @ApiOkResponse({ type: TenantDto })
  async updateBookingRules(@Body() body: UpdateTenantBookingRulesRequest): Promise<Tenant> {
    // R220, R280–R300, R440: any subset; each must be one of its offered options.
    const pick = (field: keyof UpdateTenantBookingRulesRequest, options: readonly number[]): number | undefined => {
      const value = body?.[field];
      if (value === undefined) return undefined;
      if (typeof value !== "number" || !options.includes(value)) {
        throw new BadRequestException(`${field} must be one of ${options.join(", ")}`);
      }
      return value;
    };
    const data = {
      maxVisitGapMinutes: pick("maxVisitGapMinutes", VISIT_GAP_OPTIONS),
      minBookingNoticeMinutes: pick("minBookingNoticeMinutes", BOOKING_NOTICE_OPTIONS),
      maxBookingAdvanceDays: pick("maxBookingAdvanceDays", BOOKING_ADVANCE_OPTIONS),
      changeCutoffHours: pick("changeCutoffHours", CHANGE_CUTOFF_OPTIONS),
      // R610
      reminderHoursBefore: pick("reminderHoursBefore", REMINDER_HOURS_OPTIONS),
      // R630
      travelBufferMinutes: pick("travelBufferMinutes", TRAVEL_BUFFER_OPTIONS),
      homeVisitFee: parseHomeVisitFee(body?.homeVisitFee),
      customersChooseProfessional: pickBoolean(body?.customersChooseProfessional, "customersChooseProfessional"),
    };
    if (Object.values(data).every((value) => value === undefined)) {
      throw new BadRequestException("nothing to update");
    }
    const { tenantId } = this.tenantContext.current;
    const tenant = await this.prisma.forTenant(async (tx) => {
      // R280/R290: together, whichever of the two is being changed, they must leave days to book
      if (data.minBookingNoticeMinutes !== undefined || data.maxBookingAdvanceDays !== undefined) {
        const current = await tx.tenant.findUniqueOrThrow({
          where: { id: tenantId },
          select: { minBookingNoticeMinutes: true, maxBookingAdvanceDays: true },
        });
        const notice = data.minBookingNoticeMinutes ?? current.minBookingNoticeMinutes;
        const advance = data.maxBookingAdvanceDays ?? current.maxBookingAdvanceDays;
        if (!noticeFitsAdvance(notice, advance)) {
          throw new BadRequestException("minBookingNoticeMinutes must be shorter than maxBookingAdvanceDays");
        }
      }
      return tx.tenant.update({ where: { id: tenantId }, data });
    });
    const serialized = serializeTenant(tenant);
    // The public site caches tenant settings; R290/R300 shape its pages (the
    // last bookable day, whether a booking can still be changed online), and
    // R440 decides its booking steps.
    await this.revalidation.revalidateTenant(serialized);
    return serialized;
  }

  @Patch("copy")
  @Roles("owner")
  @ApiBody({ type: UpdateTenantCopyRequestDto })
  @ApiOkResponse({ type: TenantDto })
  async updateCopy(@Body() body: UpdateTenantCopyRequest): Promise<Tenant> {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new BadRequestException("body must be an object");
    }
    const { tenantId } = this.tenantContext.current;

    return this.mutateConfig(tenantId, (current) => {
      const locales = enabledLocalesOf(current);
      const copy = { ...current.copy };

      if (body.title !== undefined) {
        assign(copy, "title", this.validatePlainCopy(body.title, "title", COPY_TITLE_MAX));
      }
      if (body.description !== undefined) {
        assign(copy, "description", this.validatePlainCopy(body.description, "description", COPY_DESCRIPTION_MAX));
      }
      if (body.titleI18n !== undefined) {
        assign(copy, "titleI18n", asLocalizedText(validateLocalizedText(body.titleI18n, "titleI18n", locales, COPY_TITLE_MAX)));
      }
      if (body.descriptionI18n !== undefined) {
        assign(
          copy,
          "descriptionI18n",
          asLocalizedText(
            validateLocalizedText(body.descriptionI18n, "descriptionI18n", locales, COPY_DESCRIPTION_MAX),
          ),
        );
      }

      // R700
      const autoTranslated = validateAutoTranslated(body.autoTranslated, ["title", "description"], locales);
      if (autoTranslated !== undefined) {
        assign(copy, "autoTranslated", autoTranslated === Prisma.DbNull ? undefined : (autoTranslated as AutoTranslated));
      }

      return Object.keys(copy).length > 0 ? { ...current, copy } : stripCopy(current);
    });
  }

  @Post("colors/reset")
  @Roles("owner")
  @ApiOkResponse({ type: TenantDto })
  async resetColors(): Promise<Tenant> {
    const { tenantId } = this.tenantContext.current;

    return this.mutateConfig(tenantId, (current) => {
      const { colors: _colors, ...rest } = current;
      return rest;
    });
  }

  private async mutateConfig(tenantId: string, mutate: (current: TenantConfig) => TenantConfig): Promise<Tenant> {
    const tenant = await this.prisma.forTenant(async (tx) => {
      await tx.$queryRaw`SELECT id FROM tenant WHERE id = ${tenantId}::uuid FOR UPDATE`;
      const current = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
      const currentConfig = (current.configJson ?? {}) as TenantConfig;
      const nextConfig = mutate(currentConfig);
      return tx.tenant.update({
        where: { id: tenantId },
        data: { configJson: nextConfig as Prisma.InputJsonValue },
      });
    });

    const serialized = serializeTenant(tenant);
    await this.revalidation.revalidateTenant(serialized);
    return serialized;
  }

  private validatePlainCopy(value: unknown, field: string, maxLength: number): string | undefined {
    if (value === null || value === undefined) {
      return undefined;
    }
    if (typeof value !== "string") {
      throw new BadRequestException(`${field} must be a string`);
    }
    const trimmed = value.trim();
    if (trimmed === "") {
      return undefined;
    }
    if (trimmed.length > maxLength) {
      throw new BadRequestException(`${field} must be at most ${maxLength} characters`);
    }
    return trimmed;
  }

  private validateColors(colors: unknown): void {
    if (!colors || typeof colors !== "object" || Array.isArray(colors)) {
      throw new BadRequestException("colors must be an object");
    }

    const invalid = Object.entries(colors as Record<string, unknown>)
      .filter(([, value]) => value !== undefined)
      .filter(([, value]) => !isValidColor(value))
      .map(([field]) => field);

    if (invalid.length > 0) {
      throw new BadRequestException(invalid.map((field) => `${field} must be a valid hex or rgb color`));
    }
  }
}

/**
 * R630: the salon's home-visit fee — undefined = unchanged, null/"" = no fee
 * ("0"), else an amount of at most two decimals (stored as numeric(10,2)).
 */
export function parseHomeVisitFee(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return "0";
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim().replace(",", ".") : "";
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(text)) {
    throw new BadRequestException("homeVisitFee must be an amount with at most two decimals, like 10 or 7.50 (0 = no fee)");
  }
  return text;
}

function pickBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "boolean") throw new BadRequestException(`${field} must be true or false`);
  return value;
}
