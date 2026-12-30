import { Injectable, Logger } from "@nestjs/common";
import { RedisService } from "../redis/redis.service.js";

export interface RateLimitResult {
  allowed: boolean;
  /** Seconds until the window resets — for a Retry-After header. */
  retryAfterSeconds: number;
}

/** One off a counter that's still running: DECR keeps its expiry, and one that expired isn't brought back below zero. */
const TAKE_BACK = `if tonumber(redis.call("GET", KEYS[1]) or "0") > 0 then return redis.call("DECR", KEYS[1]) end return 0`;

/**
 * R330: fixed-window counters in Redis. Fixed windows (one atomic INCR +
 * EXPIRE NX, RedisService.incrementInWindow) rather than sliding ones: a burst at a window edge can reach twice
 * the limit, which is fine for abuse control and costs one round trip.
 *
 * Fails open: a Redis outage must not take booking or login offline
 * (system_design.md §8). The cost is that limits lapse while Redis is down.
 */
@Injectable()
export class RateLimitService {
  private readonly logger = new Logger(RateLimitService.name);

  constructor(private readonly redis: RedisService) {}

  async hit(key: string, max: number, windowSeconds: number): Promise<RateLimitResult> {
    try {
      const fullKey = `rl:${key}`;
      const count = await this.redis.incrementInWindow(fullKey, windowSeconds);
      if (count <= max) {
        return { allowed: true, retryAfterSeconds: 0 };
      }
      const ttl = await this.redis.client.ttl(fullKey);
      return { allowed: false, retryAfterSeconds: ttl > 0 ? ttl : windowSeconds };
    } catch (error) {
      this.logger.warn(`rate limit check failed open for ${key}: ${String(error)}`);
      return { allowed: true, retryAfterSeconds: 0 };
    }
  }

  /** The current count, without adding to it (0 when unknown or Redis is down). */
  async peek(key: string): Promise<number> {
    try {
      return Number((await this.redis.client.get(`rl:${key}`)) ?? 0);
    } catch {
      return 0;
    }
  }

  /** Undoes one hit that turned out not to count. */
  async takeBack(key: string): Promise<void> {
    try {
      await this.redis.client.eval(TAKE_BACK, 1, `rl:${key}`);
    } catch {
      // The hit stays, and expires on its own.
    }
  }

  /** True the first time a key is seen in a window; also when Redis can't tell. */
  async firstInWindow(key: string, windowSeconds: number): Promise<boolean> {
    try {
      return (await this.redis.client.set(`rl:${key}`, "1", "EX", windowSeconds, "NX")) === "OK";
    } catch {
      return true;
    }
  }

  /** Forgets a key — e.g. failed logins after a successful one. */
  async reset(key: string): Promise<void> {
    try {
      await this.redis.client.del(`rl:${key}`);
    } catch {
      // Expires on its own.
    }
  }
}
