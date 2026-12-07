import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";
import { AccountDeletionService } from "./account-deletion.service.js";

const HOUR_MS = 60 * 60_000;

/**
 * R660: erases deleted accounts once their 30 days are up — hourly, inside the
 * API process, like the billing and reminder schedulers. Safe with several
 * instances running (each salon is locked before it's erased).
 * `ACCOUNT_ERASER=off` turns it off outright.
 */
@Injectable()
export class AccountDeletionScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AccountDeletionScheduler.name);
  private timers: NodeJS.Timeout[] = [];
  private running = false;

  constructor(private readonly deletion: AccountDeletionService) {}

  onApplicationBootstrap(): void {
    if (process.env.ACCOUNT_ERASER === "off" || process.env.NODE_ENV === "test") return;
    this.timers = [setInterval(() => void this.tick(), HOUR_MS), setTimeout(() => void this.tick(), 60_000)];
    for (const timer of this.timers) timer.unref();
    this.logger.log("deleted accounts checked for erasing every hour");
  }

  onModuleDestroy(): void {
    for (const timer of this.timers) clearTimeout(timer);
  }

  async tick(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.deletion.eraseDue(now);
    } catch (error) {
      this.logger.error(`erasing pass failed: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
