import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { OnboardingModule } from "../internal/onboarding.module.js";
import { NotificationModule } from "../notifications/notification.module.js";
import { PendingRegistrationStore } from "./pending-registration.store.js";
import { RegistrationController } from "./registration.controller.js";
import { RegistrationService } from "./registration.service.js";

// R730: business owners registering themselves
@Module({
  imports: [AuthModule, OnboardingModule, NotificationModule],
  controllers: [RegistrationController],
  providers: [RegistrationService, PendingRegistrationStore],
})
export class RegistrationModule {}
