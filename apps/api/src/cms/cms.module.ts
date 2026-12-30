import { Module } from "@nestjs/common";
import { BillingModule } from "../billing/billing.module.js";
import { BookingModule } from "../booking/booking.module.js";
import { BookingImportModule } from "../booking-import/booking-import.module.js";
import { NotificationModule } from "../notifications/notification.module.js";
import { TranslationModule } from "../translation/translation.module.js";
import { TenantController } from "./tenant.controller.js";
import { ServicesController } from "./services.controller.js";
import { LocationsController } from "./locations.controller.js";
import { ProfessionalsController } from "./professionals.controller.js";
import { BusinessHoursController } from "./business-hours.controller.js";
import { TimeOffController } from "./time-off.controller.js";
import { AppointmentsController } from "./appointments.controller.js";
import { DashboardController } from "./dashboard.controller.js";
import { BlockedPhonesController } from "./blocked-phones.controller.js";
import { OnboardingController } from "./onboarding.controller.js";
import { ServiceCategoriesController } from "./service-categories.controller.js";
import { PushSubscriptionsController } from "./push-subscriptions.controller.js";
import { TranslationsController } from "./translations.controller.js";
import { BookingImportController } from "./booking-import.controller.js";
import { OnboardingService } from "./onboarding.service.js";
import { RevalidationService } from "./revalidation.service.js";
import { DashboardService } from "./dashboard.service.js";

@Module({
  imports: [BookingModule, BookingImportModule, BillingModule, NotificationModule, TranslationModule],
  controllers: [
    TenantController,
    ServicesController,
    LocationsController,
    ProfessionalsController,
    BusinessHoursController,
    TimeOffController,
    AppointmentsController,
    DashboardController,
    BlockedPhonesController,
    OnboardingController,
    ServiceCategoriesController,
    // R620
    PushSubscriptionsController,
    // R700
    TranslationsController,
    // R720
    BookingImportController,
  ],
  providers: [RevalidationService, DashboardService, OnboardingService],
})
export class CmsModule {}
