import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";
import { RetentionService } from "./retention.service.js";

const DAY_MS = 24 * 60 * 60_000;

/**
 * R680: one retention pass a day (and one shortly after start-up), inside the
 * API process like the other schedulers. Several instances running it at once
 * is harmless: anonymizing and deleting are idempotent.
 * `RETENTION_SCHEDULER=off` turns it off outright.
 */
@Injectable()
export class RetentionScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(RetentionScheduler.name);
  private timers: NodeJS.Timeout[] = [];
  private running = false;

  constructor(private readonly retention: RetentionService) {}

  onApplicationBootstrap(): void {
    if (process.env.RETENTION_SCHEDULER === "off" || process.env.NODE_ENV === "test") return;
    this.timers = [setInterval(() => void this.tick(), DAY_MS), setTimeout(() => void this.tick(), 5 * 60_000)];
    for (const timer of this.timers) timer.unref();
    this.logger.log("retention checked daily");
  }

  onModuleDestroy(): void {
    for (const timer of this.timers) clearTimeout(timer);
  }

  async tick(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.retention.run(now);
    } catch (error) {
      this.logger.error(`retention pass failed: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
