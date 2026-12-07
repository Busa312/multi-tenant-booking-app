import { Module } from "@nestjs/common";
import { ContactModule } from "../contact/contact.module.js";
import { OnboardingModule } from "../internal/onboarding.module.js";
import { BillingModule } from "../billing/billing.module.js";
import { BookingImportModule } from "../booking-import/booking-import.module.js";
import { AccountModule } from "../account/account.module.js";
import { AdminAuthService } from "./admin-auth.service.js";
import { AdminMfaService } from "./admin-mfa.service.js";
import { AdminSessionGuard } from "./admin-session.guard.js";
import { AdminApiController } from "./admin-api.controller.js";
import { AdminPageController } from "./admin-page.controller.js";

// R430: the platform admin page and its API
@Module({
  imports: [OnboardingModule, BillingModule, ContactModule, BookingImportModule, AccountModule],
  controllers: [AdminPageController, AdminApiController],
  providers: [AdminAuthService, AdminMfaService, AdminSessionGuard],
})
export class AdminModule {}
