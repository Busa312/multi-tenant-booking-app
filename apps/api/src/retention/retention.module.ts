import { Module } from "@nestjs/common";
import { RetentionService } from "./retention.service.js";
import { RetentionScheduler } from "./retention-scheduler.service.js";

// R680: bookings anonymized after two years, invoices deleted after six
@Module({
  providers: [RetentionService, RetentionScheduler],
})
export class RetentionModule {}
