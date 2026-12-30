import { BadRequestException } from "@nestjs/common";
import type { BookingRefusalCode } from "@booking/shared-types";

/**
 * A booking the salon's own setup rules out. To an API client it is the plain
 * 400 it always was; `code` and `values` let the spreadsheet import (R650)
 * say it in the reader's language.
 */
export class BookingRefusedException extends BadRequestException {
  constructor(
    readonly code: BookingRefusalCode,
    readonly values: Record<string, string>,
    message: string,
  ) {
    super(message);
  }
}
