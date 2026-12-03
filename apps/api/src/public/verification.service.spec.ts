import { BadRequestException, HttpException, ServiceUnavailableException } from "@nestjs/common";
import { VerificationService } from "./verification.service.js";
import { hashToken } from "../booking/magic-link.js";
import type { RedisService } from "../redis/redis.service.js";
import type { TenantContextService } from "../tenant/tenant-context.service.js";

const TENANT_ID = "11111111-1111-1111-1111-111111111111";
const PHONE = "+995 555 12 34 56";

/** An in-memory stand-in for Redis: enough of get/set (incl. NX)/del/incr/expire/ttl to drive the flow. */
function fakeRedis() {
  const store = new Map<string, string>();
  const client = {
    get: jest.fn(async (k: string) => store.get(k) ?? null),
    set: jest.fn(async (k: string, v: string, ...options: unknown[]) => {
      if (options.includes("NX") && store.has(k)) return null;
      store.set(k, v);
      return "OK";
    }),
    ttl: jest.fn(async () => 42),
    del: jest.fn(async (k: string) => (store.delete(k) ? 1 : 0)),
    incr: jest.fn(async (k: string) => {
      const next = Number(store.get(k) ?? 0) + 1;
      store.set(k, String(next));
      return next;
    }),
    expire: jest.fn(async () => 1),
  };
  // RedisService.incrementInWindow — the atomic INCR + EXPIRE NX
  const incrementInWindow = jest.fn((k: string) => client.incr(k));
  /** The resend cooldown running out, without waiting a real minute. */
  const passMinute = () => {
    for (const k of [...store.keys()]) if (k.startsWith("otp-cooldown:")) store.delete(k);
  };
  return { store, service: { client, incrementInWindow } as unknown as RedisService, client, passMinute };
}

const setup = () => {
  const redis = fakeRedis();
  const tenantContext = { current: { tenantId: TENANT_ID } } as unknown as TenantContextService;
  return { service: new VerificationService(redis.service, tenantContext), redis };
};

describe("VerificationService", () => {
  it("issues a six-digit code and stores only its hash", async () => {
    const { service, redis } = setup();

    const { devCode } = await service.start(PHONE);

    expect(devCode).toMatch(/^\d{6}$/);
    const stored = [...redis.store.values()];
    expect(stored).toContain(hashToken(devCode as string));
    // The code itself must never be at rest.
    expect(stored).not.toContain(devCode);
  });

  it("verifies a correct code and issues a token the booking can consume", async () => {
    const { service } = setup();
    const { devCode } = await service.start(PHONE);

    const token = await service.verify(PHONE, devCode as string);

    expect(token).toMatch(/^[0-9a-f]{64}$/);
    await expect(service.consume(PHONE, token)).resolves.toBeUndefined();
  });

  it("treats a number as the same however it is punctuated", async () => {
    // "+995 555 12 34 56" and "+995555123456" are one number to a customer, and
    // must be one number here or verifying would never match the booking.
    const { service } = setup();
    const { devCode } = await service.start(PHONE);

    const token = await service.verify("+995555123456", devCode as string);

    await expect(service.consume("995 555 123456", token)).resolves.toBeUndefined();
  });

  it("rejects a wrong code and an expired one identically", async () => {
    const { service } = setup();
    await service.start(PHONE);

    // No code outstanding for this second number at all.
    await expect(service.verify("+995500000000", "000000")).rejects.toThrow("That code isn't right, or it has expired.");
    await expect(service.verify(PHONE, "000000")).rejects.toThrow("That code isn't right, or it has expired.");
  });

  it("burns the code after five wrong attempts", async () => {
    const { service } = setup();
    const { devCode } = await service.start(PHONE);

    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(service.verify(PHONE, "000000")).rejects.toThrow(BadRequestException);
    }
    // Even the right code is now worthless — otherwise the attempt cap would
    // only slow guessing down rather than stop it.
    await expect(service.verify(PHONE, devCode as string)).rejects.toThrow(BadRequestException);
  });

  it("makes a code single-use", async () => {
    const { service } = setup();
    const { devCode } = await service.start(PHONE);
    await service.verify(PHONE, devCode as string);

    await expect(service.verify(PHONE, devCode as string)).rejects.toThrow(BadRequestException);
  });

  it("makes the booking token single-use", async () => {
    const { service } = setup();
    const { devCode } = await service.start(PHONE);
    const token = await service.verify(PHONE, devCode as string);
    await service.consume(PHONE, token);

    await expect(service.consume(PHONE, token)).rejects.toThrow("This phone number hasn't been verified");
  });

  it("won't let a token verified for one number authorize another", async () => {
    const { service } = setup();
    const { devCode } = await service.start(PHONE);
    const token = await service.verify(PHONE, devCode as string);

    await expect(service.consume("+995500000000", token)).rejects.toThrow(
      "This phone number hasn't been verified",
    );
  });

  it("refuses an unverified booking outright", async () => {
    const { service } = setup();

    await expect(service.consume(PHONE, "")).rejects.toThrow("This phone number hasn't been verified");
    await expect(service.consume(PHONE, "a".repeat(64))).rejects.toThrow("This phone number hasn't been verified");
  });

  it("stops sending after five codes to one number", async () => {
    const { service, redis } = setup();

    for (let i = 0; i < 5; i++) {
      await service.start(PHONE);
      redis.passMinute();
    }
    await expect(service.start(PHONE)).rejects.toThrow("Too many codes requested");
  });

  it("sends at most one code per number per minute, however the page was refreshed", async () => {
    const { service, redis } = setup();
    const { devCode } = await service.start(PHONE);

    const early = await service.start("+995555123456").catch((error: unknown) => error);

    expect(early).toBeInstanceOf(HttpException);
    expect((early as HttpException).getStatus()).toBe(429);
    expect((early as HttpException).getResponse()).toEqual({ code: "otp_cooldown", retryAfterSeconds: 42 });
    // The refused request neither replaced the code already texted…
    await expect(service.verify(PHONE, devCode as string)).resolves.toMatch(/^[0-9a-f]{64}$/);
    // …nor spent the number's hourly allowance.
    expect(redis.store.get(`otp-sends:${TENANT_ID}:${hashToken("995555123456")}`)).toBe("1");

    redis.passMinute();
    await expect(service.start(PHONE)).resolves.toHaveProperty("devCode");
  });

  it("keeps the minute per number: another number isn't held up", async () => {
    const { service } = setup();
    await service.start(PHONE);

    await expect(service.start("+995 555 99 88 77")).resolves.toHaveProperty("devCode");
  });

  it("fails closed when Redis is unreachable", async () => {
    // The opposite of the resend limiter, which fails open: there, a Redis
    // outage must not block link recovery; here, it must not let an unverified
    // number through.
    const { service, redis } = setup();
    redis.client.get.mockRejectedValue(new Error("connection refused"));

    await expect(service.consume(PHONE, "a".repeat(64))).rejects.toThrow(ServiceUnavailableException);
  });

  it("rejects a phone number too short to be one", async () => {
    const { service } = setup();

    await expect(service.start("12")).rejects.toThrow("A valid phone number is required");
  });

  it("refuses a number no text can reach, so no code screen waits for nothing", async () => {
    const { service } = setup();
    await expect(service.start("123456")).rejects.toThrow("A valid phone number is required");
    // A Georgian landline without its country code isn't a mobile either
    await expect(service.start("322123456")).rejects.toThrow("A valid phone number is required");
  });
});
