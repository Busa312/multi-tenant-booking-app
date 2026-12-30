import { BadRequestException, Body, Controller, Get, HttpCode, HttpException, HttpStatus, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import type { TranslateRequest, TranslateResponse, TranslationConfigResponse } from "@booking/shared-types";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import { RolesGuard } from "../auth/guards/roles.guard.js";
import { Roles } from "../auth/decorators/roles.decorator.js";
import { TranslateRequestDto, TranslateResponseDto, TranslationConfigResponseDto } from "../common/dto.js";
import { LOCALIZED_TEXT_MAX, SUPPORTED_CONTENT_LOCALES } from "../common/i18n-validation.js";
import { RateLimitService } from "../rate-limit/rate-limit.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { TranslationService } from "../translation/translation.service.js";

// R700: each text costs money, so a business gets plenty for setting up a long
// price list in a day and no more.
const PER_DAY = 400;
const DAY_SECONDS = 86_400;

/**
 * R700: drafts of a form's text in the site's other languages. Nothing is
 * stored here: the form shows the drafts, marked as automatic, and saves them
 * with everything else.
 */
@ApiTags("cms-translations")
@ApiBearerAuth()
@Controller("cms/translations")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("owner")
export class TranslationsController {
  constructor(
    private readonly translation: TranslationService,
    private readonly rateLimit: RateLimitService,
    private readonly tenantContext: TenantContextService,
  ) {}

  @Get("config")
  @ApiOkResponse({ type: TranslationConfigResponseDto })
  config(): TranslationConfigResponse {
    return { available: this.translation.available };
  }

  @Post()
  @HttpCode(200)
  @ApiBody({ type: TranslateRequestDto })
  @ApiOkResponse({ type: TranslateResponseDto })
  async translate(@Body() body: TranslateRequest): Promise<TranslateResponse> {
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text || text.length > LOCALIZED_TEXT_MAX) {
      throw new BadRequestException(`text must be 1 to ${LOCALIZED_TEXT_MAX} characters`);
    }
    if (body.kind !== "text" && body.kind !== "name") {
      throw new BadRequestException('kind must be "text" or "name"');
    }
    const { from, to } = body;
    if (!SUPPORTED_CONTENT_LOCALES.includes(from)) {
      throw new BadRequestException("from is not a supported language");
    }
    if (!Array.isArray(to) || to.length === 0 || to.some((locale) => !SUPPORTED_CONTENT_LOCALES.includes(locale))) {
      throw new BadRequestException("to must list supported languages");
    }
    const targets = [...new Set(to)].filter((locale) => locale !== from);

    if (body.kind === "name") {
      return { translations: this.translation.translateName(text, from, targets) };
    }
    const { tenantId } = this.tenantContext.current;
    const { allowed, retryAfterSeconds } = await this.rateLimit.hit(`translate:${tenantId}`, PER_DAY, DAY_SECONDS);
    if (!allowed) {
      throw new HttpException({ code: "rate_limited", retryAfterSeconds }, HttpStatus.TOO_MANY_REQUESTS);
    }
    return { translations: await this.translation.translateText(text, from, targets) };
  }
}
