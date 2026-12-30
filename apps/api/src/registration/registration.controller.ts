import { Body, Controller, Get, HttpCode, Post, Query, Res } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiOkResponse, ApiQuery, ApiTags } from "@nestjs/swagger";
import type { FastifyReply } from "fastify";
import type {
  CmsSession,
  ConfirmRegistrationRequest,
  RegistrationAddress,
  ResendRegistrationCodeRequest,
  StartRegistrationRequest,
  StartRegistrationResponse,
} from "@booking/shared-types";
import { sessionCookieConfig, setSessionCookie, type SessionCookieConfig } from "../auth/session-cookie.js";
import {
  CmsSessionDto,
  ConfirmRegistrationRequestDto,
  RegistrationAddressDto,
  RegistrationCodeErrorResponseDto,
  RegistrationErrorResponseDto,
  ResendRegistrationCodeRequestDto,
  StartRegistrationRequestDto,
  StartRegistrationResponseDto,
} from "../common/dto.js";
import { RateLimit } from "../rate-limit/rate-limit.decorator.js";
import { RegistrationService } from "./registration.service.js";

const HOUR = 60 * 60;

/** R730: registering a business, from the CMS. No login yet, so everything is limited per address (R330). */
@ApiTags("cms-registration")
@Controller("cms/registration")
export class RegistrationController {
  private readonly cookie: SessionCookieConfig;

  constructor(
    private readonly registration: RegistrationService,
    config: ConfigService,
  ) {
    this.cookie = sessionCookieConfig((key) => config.get<string>(key));
  }

  @Get("address")
  @RateLimit({ name: "registration-address", max: 120, windowSeconds: 10 * 60 })
  @ApiQuery({ name: "name", required: false, description: "Suggest a free address for this business name" })
  @ApiQuery({ name: "address", required: false, description: "Check this address instead" })
  @ApiOkResponse({ type: RegistrationAddressDto })
  address(@Query("name") name?: string, @Query("address") address?: string): Promise<RegistrationAddress> {
    return address === undefined ? this.registration.suggestAddress(name ?? "") : this.registration.checkAddress(address);
  }

  @Post()
  @HttpCode(200)
  @RateLimit({ name: "registration", max: 10, windowSeconds: HOUR }, { name: "registration-day", max: 30, windowSeconds: 24 * HOUR })
  @ApiBody({ type: StartRegistrationRequestDto })
  @ApiOkResponse({ type: StartRegistrationResponseDto })
  @ApiBadRequestResponse({ type: RegistrationErrorResponseDto })
  @ApiConflictResponse({ type: RegistrationErrorResponseDto, description: "The address is taken" })
  start(@Body() body: StartRegistrationRequest): Promise<StartRegistrationResponse> {
    return this.registration.start(body);
  }

  @Post("resend")
  @HttpCode(200)
  @RateLimit({ name: "registration", max: 10, windowSeconds: HOUR }, { name: "registration-day", max: 30, windowSeconds: 24 * HOUR })
  @ApiBody({ type: ResendRegistrationCodeRequestDto })
  @ApiOkResponse({ type: StartRegistrationResponseDto })
  @ApiBadRequestResponse({ type: RegistrationCodeErrorResponseDto })
  resend(@Body() body: ResendRegistrationCodeRequest): Promise<StartRegistrationResponse> {
    return this.registration.resend(body);
  }

  @Post("confirm")
  @HttpCode(200)
  @RateLimit({ name: "registration-confirm", max: 30, windowSeconds: HOUR })
  @ApiBody({ type: ConfirmRegistrationRequestDto })
  @ApiOkResponse({ type: CmsSessionDto, description: "The business exists; sets the httpOnly session cookie" })
  @ApiBadRequestResponse({ type: RegistrationCodeErrorResponseDto })
  @ApiConflictResponse({ type: RegistrationErrorResponseDto, description: "The address was taken meanwhile" })
  async confirm(@Body() body: ConfirmRegistrationRequest, @Res({ passthrough: true }) reply: FastifyReply): Promise<CmsSession> {
    const { token, session } = await this.registration.confirm(body);
    setSessionCookie(reply, token, new Date(session.expiresAt), this.cookie);
    return session;
  }
}
