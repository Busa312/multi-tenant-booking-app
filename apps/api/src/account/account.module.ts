import { Module } from "@nestjs/common";
import { RevalidationService } from "../cms/revalidation.service.js";
import { AccountController } from "./account.controller.js";
import { AccountDeletionService } from "./account-deletion.service.js";
import { AccountDeletionScheduler } from "./account-deletion-scheduler.service.js";

// R660: deleting a business account — by its owner (CMS) or the platform admin — and erasing it 30 days later
@Module({
  controllers: [AccountController],
  providers: [AccountDeletionService, AccountDeletionScheduler, RevalidationService],
  exports: [AccountDeletionService],
})
export class AccountModule {}
