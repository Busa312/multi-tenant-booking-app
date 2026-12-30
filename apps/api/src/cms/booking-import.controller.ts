import { Body, Controller, Get, HttpCode, Post, Query, StreamableFile, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOkResponse, ApiProduces, ApiQuery, ApiTags } from "@nestjs/swagger";
import type { ImportBookingsRequest, ImportBookingsResponse } from "@booking/shared-types";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import { RolesGuard } from "../auth/guards/roles.guard.js";
import { Roles } from "../auth/decorators/roles.decorator.js";
import { BookingImportService } from "../booking-import/booking-import.service.js";
import { ImportBookingsRequestDto, ImportBookingsResponseDto } from "../common/dto.js";
import { RateLimit } from "../rate-limit/rate-limit.decorator.js";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * R720: the owner brings their own upcoming bookings in from a spreadsheet —
 * R650's import, the same service the platform admin's page uses. Owner only:
 * it writes to everyone's calendar.
 */
@ApiTags("cms-booking-import")
@ApiBearerAuth()
@Controller("cms/booking-import")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("owner")
export class BookingImportController {
  constructor(private readonly bookingImport: BookingImportService) {}

  @Get("template")
  @ApiQuery({ name: "lang", required: false, enum: ["en", "ka", "ru"], description: "The second language of the template's texts; Georgian unless ru" })
  @ApiProduces(XLSX)
  async template(@Query("lang") lang?: string): Promise<StreamableFile> {
    const { fileName, file } = await this.bookingImport.template(lang === "ru" ? "ru" : "ka");
    return new StreamableFile(file, { type: XLSX, disposition: `attachment; filename="${fileName}"` });
  }

  // A check tries every row inside one long transaction: heavy enough to limit.
  @Post()
  @HttpCode(200)
  @RateLimit({ name: "cms-import", max: 60, windowSeconds: 60 * 60 })
  @ApiBody({ type: ImportBookingsRequestDto })
  @ApiOkResponse({ type: ImportBookingsResponseDto })
  run(@Body() body: ImportBookingsRequest): Promise<ImportBookingsResponse> {
    return this.bookingImport.run(body);
  }
}
