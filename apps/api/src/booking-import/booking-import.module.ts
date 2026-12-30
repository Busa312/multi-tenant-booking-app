import { Module } from "@nestjs/common";
import { BookingModule } from "../booking/booking.module.js";
import { BookingImportService } from "./booking-import.service.js";

// R650: a business's upcoming bookings, imported from a spreadsheet by the platform admin, or by its owner (R720)
@Module({
  imports: [BookingModule],
  providers: [BookingImportService],
  exports: [BookingImportService],
})
export class BookingImportModule {}
