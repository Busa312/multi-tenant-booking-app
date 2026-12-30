import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { HttpException, Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { RedisService } from "../redis/redis.service.js";

/** What waits for the code. Never the password itself. */
export interface PendingRegistration {
  businessName: string;
  subdomain: string;
  email: string;
  passwordHash: string;
  phone: string | null;
  termsVersion: string;
}

interface Stored extends PendingRegistration {
  codeHash: string;
}

export interface IssuedCode {
  registrationId: string;
  code: string;
  expiresAt: Date;
}

const TTL_SECONDS = 30 * 60;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 60;
/** Longer than creating a business takes; an API that dies midway frees the code by itself. */
const CLAIM_SECONDS = 60;

const pendingKey = (id: string) => `registration:${id}`;
const attemptsKey = (id: string) => `registration-attempts:${id}`;
const cooldownKey = (id: string) => `registration-cooldown:${id}`;
const claimKey = (id: string) => `registration-claim:${id}`;

/** The id is a random secret, so a stolen copy of the store alone can't be matched to a code by looking codes up in a table. */
const hashCode = (id: string, code: string) => createHash("sha256").update(`${id}:${code}`).digest("hex");
const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/**
 * R730: registrations whose email isn't confirmed yet. In Redis and nowhere
 * else, for 30 minutes: an unfinished one leaves nothing behind. Like phone
 * verification it fails closed — without Redis there's no telling whether the
 * email was confirmed.
 */
@Injectable()
export class PendingRegistrationStore {
  private readonly logger = new Logger(PendingRegistrationStore.name);

  constructor(private readonly redis: RedisService) {}

  async create(pending: PendingRegistration): Promise<IssuedCode> {
    return this.save(randomBytes(32).toString("base64url"), pending);
  }

  /** Seconds to wait before another code may be asked for; 0 = this one may, and the wait starts again. */
  async claimResend(id: string): Promise<number> {
    return this.withRedis(async () => {
      if (await this.redis.client.set(cooldownKey(id), "1", "EX", RESEND_COOLDOWN_SECONDS, "NX")) return 0;
      const ttl = await this.redis.client.ttl(cooldownKey(id));
      return ttl > 0 ? ttl : RESEND_COOLDOWN_SECONDS;
    });
  }

  async find(id: string): Promise<PendingRegistration | null> {
    const stored = await this.read(id);
    if (!stored) return null;
    const { codeHash: _codeHash, ...pending } = stored;
    return pending;
  }

  /** A new code for the same registration; the old one stops working. */
  async renew(id: string, pending: PendingRegistration): Promise<IssuedCode> {
    return this.save(id, pending);
  }

  /** "wrong" can be tried again; "expired" (too old, or guessed at too often) needs a new code. */
  async checkCode(id: string, code: string): Promise<PendingRegistration | "wrong" | "expired"> {
    const stored = await this.read(id);
    if (!stored) return "expired";
    // Counted before the check, so a burst of guesses can't slip past the limit.
    const attempts = await this.withRedis(() => this.redis.incrementInWindow(attemptsKey(id), TTL_SECONDS));
    if (attempts > MAX_ATTEMPTS) return "expired";
    const { codeHash, ...pending } = stored;
    return timingSafeEqual(Buffer.from(codeHash), Buffer.from(hashCode(id, code))) ? pending : "wrong";
  }

  /**
   * True for exactly one caller, who creates the business and then says how it
   * went: `finish` uses the registration up, `release` lets its code be entered
   * again. Until then the registration is still there, so a failure loses nothing.
   */
  async claim(id: string): Promise<boolean> {
    return this.withRedis(async () => {
      if (!(await this.redis.client.set(claimKey(id), "1", "EX", CLAIM_SECONDS, "NX"))) return false;
      // Finished by someone else between reading it and claiming it.
      return (await this.redis.client.get(pendingKey(id))) !== null;
    });
  }

  /** Best effort: the business exists by now. The claim stays, and outlives any request still under way. */
  async finish(id: string): Promise<void> {
    await this.quietly(() => this.redis.client.del(pendingKey(id), attemptsKey(id)));
  }

  /** Best effort too: without it the claim runs out within a minute. */
  async release(id: string): Promise<void> {
    await this.quietly(() => this.redis.client.del(claimKey(id)));
  }

  private async save(registrationId: string, pending: PendingRegistration): Promise<IssuedCode> {
    const code = newCode();
    const stored: Stored = { ...pending, codeHash: hashCode(registrationId, code) };
    await this.withRedis(async () => {
      await this.redis.client.set(pendingKey(registrationId), JSON.stringify(stored), "EX", TTL_SECONDS);
      await this.redis.client.del(attemptsKey(registrationId));
      await this.redis.client.set(cooldownKey(registrationId), "1", "EX", RESEND_COOLDOWN_SECONDS);
    });
    return { registrationId, code, expiresAt: new Date(Date.now() + TTL_SECONDS * 1000) };
  }

  private async read(id: string): Promise<Stored | null> {
    const json = await this.withRedis(() => this.redis.client.get(pendingKey(id)));
    return json ? (JSON.parse(json) as Stored) : null;
  }

  private async quietly(operation: () => Promise<unknown>): Promise<void> {
    await operation().catch((error: unknown) => this.logger.warn(`registration store: ${(error as Error).message}`));
  }

  private async withRedis<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException("Registration is unavailable right now. Please try again.");
    }
  }
}
