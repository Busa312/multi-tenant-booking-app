import { Body, Controller, Get, HttpCode, Post, Res, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiBearerAuth, ApiBody, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import type { FastifyReply } from "fastify";
import type { AccountDeletionPreview, AccountDeletionResponse, DeleteAccountRequest, JwtClaims } from "@booking/shared-types";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import { RolesGuard } from "../auth/guards/roles.guard.js";
import { Roles } from "../auth/decorators/roles.decorator.js";
import { CurrentUser } from "../auth/decorators/current-user.decorator.js";
import { clearSessionCookie, sessionCookieConfig, type SessionCookieConfig } from "../auth/session-cookie.js";
import { AccountDeletionPreviewDto, AccountDeletionResponseDto, DeleteAccountRequestDto } from "../common/dto.js";
import { RateLimit } from "../rate-limit/rate-limit.decorator.js";
import { AccountDeletionService } from "./account-deletion.service.js";

// R660: the owner deletes the business account. Professionals never can.
@ApiTags("cms-account")
@ApiBearerAuth()
@Controller("cms/account")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("owner")
export class AccountController {
  private readonly cookie: SessionCookieConfig;

  constructor(
    private readonly deletion: AccountDeletionService,
    config: ConfigService,
  ) {
    this.cookie = sessionCookieConfig((key) => config.get<string>(key));
  }

  @Get("deletion")
  @ApiOkResponse({ type: AccountDeletionPreviewDto })
  preview(): Promise<AccountDeletionPreview> {
    return this.deletion.preview();
  }

  // R330: a password is checked here, so it is limited like a sign-in.
  @Post("deletion")
  @HttpCode(200)
  @RateLimit({ name: "account-delete", max: 10, windowSeconds: 15 * 60 })
  @ApiBody({ type: DeleteAccountRequestDto })
  @ApiOkResponse({ type: AccountDeletionResponseDto, description: "Ends every session, this one included, and drops its cookie" })
  async delete(
    @CurrentUser() user: JwtClaims,
    @Body() body: DeleteAccountRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AccountDeletionResponse> {
    const result = await this.deletion.deleteByOwner(user.sub, body);
    clearSessionCookie(reply, this.cookie);
    return result;
  }
}
