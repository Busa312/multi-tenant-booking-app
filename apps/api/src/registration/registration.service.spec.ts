import { ConflictException, HttpException } from "@nestjs/common";
import * as bcrypt from "bcryptjs";
import type { StartRegistrationRequest } from "@booking/shared-types";
import type { ConfigService } from "@nestjs/config";
import type { AuthService } from "../auth/auth.service.js";
import type { NewTenant, OnboardingService } from "../internal/onboarding.service.js";
import type { MailService, OutgoingMail } from "../notifications/mail.service.js";
import type { RateLimitService } from "../rate-limit/rate-limit.service.js";
import type { RedisService } from "../redis/redis.service.js";
import { PendingRegistrationStore } from "./pending-registration.store.js";
import { RegistrationService } from "./registration.service.js";

const FORM: StartRegistrationRequest = {
  businessName: " Aura Studio ",
  subdomain: "Aura",
  email: " Nino@Example.GE ",
  password: "correct horse battery",
  phone: "",
  acceptedTermsVersion: "2026-12-30",
  locale: "en",
};

function fakeRedis() {
  const store = new Map<string, string>();
  const client = {
    get: async (k: string) => store.get(k) ?? null,
    set: async (k: string, v: string, ...options: unknown[]) => {
      if (options.includes("NX") && store.has(k)) return null;
      store.set(k, v);
      return "OK";
    },
    ttl: async () => 42,
    del: async (...keys: string[]) => keys.filter((k) => store.delete(k)).length,
  };
  const incrementInWindow = async (k: string) => {
    const next = Number(store.get(k) ?? 0) + 1;
    store.set(k, String(next));
    return next;
  };
  return { store, service: { client, incrementInWindow } as unknown as RedisService };
}

const setup = (options: { taken?: string[]; mail?: "sends" | "fails" | "none"; env?: Record<string, string> } = {}) => {
  const redis = fakeRedis();
  const mails: OutgoingMail[] = [];
  const mailMode = options.mail ?? "sends";
  const mail = {
    configured: mailMode !== "none",
    send: jest.fn(async (outgoing: OutgoingMail) => {
      mails.push(outgoing);
      return mailMode === "sends";
    }),
  };
  const taken = new Set(options.taken ?? []);
  const onboarding = {
    takenSubdomains: jest.fn(async (names: string[]) => new Set(names.filter((name) => taken.has(name)))),
    createTenant: jest.fn(async (input: NewTenant) => {
      if (taken.has(input.subdomain)) throw new ConflictException("taken");
      return { tenantId: "t1", subdomain: input.subdomain, ownerUserId: "u1", ownerEmail: input.ownerEmail };
    }),
  };
  const auth = { signInNewOwner: jest.fn().mockResolvedValue({ token: "jwt", session: { userId: "u1" } }) };
  const limits = { hit: jest.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 }) };
  const env: Record<string, string> = { CONTACT_NOTIFY_EMAIL: "staff@example.ge", ...options.env };
  const service = new RegistrationService(
    new PendingRegistrationStore(redis.service),
    onboarding as unknown as OnboardingService,
    auth as unknown as AuthService,
    mail as unknown as MailService,
    limits as unknown as RateLimitService,
    { get: (key: string) => env[key] } as unknown as ConfigService,
  );
  const lastCode = () => /\b\d{6}\b/.exec(mails.filter((sent) => sent.kind === "registration_code").at(-1)?.content.subject ?? "")?.[0] ?? "";
  return { service, redis, mails, onboarding, auth, limits, taken, lastCode };
};

const failure = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(HttpException);
  return { status: (error as HttpException).getStatus(), body: (error as HttpException).getResponse() as Record<string, unknown> };
};

// R730
describe("RegistrationService", () => {
  it("emails a code and creates nothing until it's entered", async () => {
    const { service, mails, onboarding } = setup();
    const answer = await service.start(FORM);

    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: "nino@example.ge", kind: "registration_code" });
    expect(answer.devCode).toBeNull();
    expect(onboarding.createTenant).not.toHaveBeenCalled();
  });

  it("keeps neither the password nor the code readable while it waits", async () => {
    const { service, redis, lastCode } = setup();
    await service.start(FORM);
    const kept = [...redis.store.values()].join(" ");
    expect(kept).not.toContain(FORM.password);
    expect(kept).not.toContain(lastCode());
  });

  it("creates the business with the right code, signs its owner in and tells staff", async () => {
    const { service, onboarding, auth, mails, lastCode } = setup();
    const { registrationId } = await service.start({ ...FORM, phone: "599 12 34 56" });

    await expect(service.confirm({ registrationId, code: lastCode() })).resolves.toMatchObject({ token: "jwt" });

    const created = onboarding.createTenant.mock.calls[0]?.[0] as NewTenant;
    expect(created).toMatchObject({
      name: "Aura Studio",
      subdomain: "aura",
      ownerEmail: "nino@example.ge",
      timezone: "Asia/Tbilisi",
      selfRegistration: { phone: "599 12 34 56", termsVersion: "2026-12-30" },
    });
    expect(await bcrypt.compare(FORM.password, created.passwordHash)).toBe(true);
    expect(auth.signInNewOwner).toHaveBeenCalledWith("t1", "u1");
    expect(mails.at(-1)).toMatchObject({ kind: "new_business", to: ["staff@example.ge"] });
  });

  it("creates one business however often the code is sent in", async () => {
    const { service, onboarding, lastCode } = setup();
    const { registrationId } = await service.start(FORM);
    const code = lastCode();
    const results = await Promise.allSettled([service.confirm({ registrationId, code }), service.confirm({ registrationId, code })]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(onboarding.createTenant).toHaveBeenCalledTimes(1);
  });

  it("lets the same code be entered again when creating the business failed", async () => {
    const { service, onboarding, lastCode } = setup();
    const { registrationId } = await service.start(FORM);
    onboarding.createTenant.mockRejectedValueOnce(new Error("connection lost"));

    await expect(service.confirm({ registrationId, code: lastCode() })).rejects.toThrow("connection lost");
    await expect(service.confirm({ registrationId, code: lastCode() })).resolves.toMatchObject({ token: "jwt" });
    // …and once it worked, never again
    expect((await failure(service.confirm({ registrationId, code: lastCode() }))).body).toMatchObject({ reason: "expired" });
    expect(onboarding.createTenant).toHaveBeenCalledTimes(2);
  });

  it("registers the business even when staff can't be told, or the API's address is written wrong", async () => {
    const { service, mails, lastCode } = setup({ env: { API_PUBLIC_URL: "api.book-it.ge" } });
    const { registrationId } = await service.start(FORM);
    await expect(service.confirm({ registrationId, code: lastCode() })).resolves.toMatchObject({ token: "jwt" });
    await new Promise((resolve) => setImmediate(resolve));
    expect(mails.at(-1)).toMatchObject({ kind: "new_business" });
  });

  it("refuses the right code after five wrong ones, until a new one is sent", async () => {
    const { service, redis, onboarding, lastCode } = setup();
    const { registrationId } = await service.start(FORM);
    const wrong = lastCode() === "000000" ? "000001" : "000000";
    for (let guess = 0; guess < 5; guess++) {
      expect((await failure(service.confirm({ registrationId, code: wrong }))).body).toMatchObject({ code: "registration_code", reason: "wrong" });
    }
    expect((await failure(service.confirm({ registrationId, code: lastCode() }))).body).toMatchObject({ reason: "expired" });

    redis.store.delete(`registration-cooldown:${registrationId}`);
    await service.resend({ registrationId, locale: "ka" });
    await service.confirm({ registrationId, code: lastCode() });
    expect(onboarding.createTenant).toHaveBeenCalledTimes(1);
  });

  it("sends another code only a minute after the last", async () => {
    const { service } = setup();
    const { registrationId } = await service.start(FORM);
    expect(await failure(service.resend({ registrationId, locale: "en" }))).toMatchObject({ status: 429, body: { retryAfterSeconds: 42 } });
  });

  it("limits the codes one email can be sent", async () => {
    const { service, limits, mails } = setup();
    limits.hit.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });
    expect((await failure(service.start(FORM))).status).toBe(429);
    expect(mails).toHaveLength(0);
  });

  it("says an address is taken, in the form and when someone takes it meanwhile", async () => {
    const { service, taken, lastCode } = setup();
    const { registrationId } = await service.start(FORM);
    taken.add("aura");
    const answer = { status: 409, body: { code: "registration_field", field: "subdomain", reason: "taken" } };
    expect(await failure(service.start(FORM))).toMatchObject(answer);
    expect(await failure(service.confirm({ registrationId, code: lastCode() }))).toMatchObject(answer);
  });

  it.each([
    [{ businessName: " " }, "businessName", "missing"],
    [{ businessName: "a".repeat(121) }, "businessName", "too_long"],
    [{ subdomain: "au ra" }, "subdomain", "invalid"],
    [{ subdomain: "billing" }, "subdomain", "reserved"],
    [{ email: "nino" }, "email", "invalid"],
    [{ password: "short" }, "password", "too_short"],
    [{ password: "ა".repeat(40) }, "password", "too_long"],
    [{ phone: "call me" }, "phone", "invalid"],
    [{ acceptedTermsVersion: "" }, "terms", "missing"],
  ])("refuses %j", async (change, field, reason) => {
    const { service } = setup();
    expect((await failure(service.start({ ...FORM, ...change }))).body).toMatchObject({ field, reason });
  });

  it("hands the code back only in development without a mail provider", async () => {
    expect((await setup({ mail: "none", env: { NODE_ENV: "development" } }).service.start(FORM)).devCode).toMatch(/^\d{6}$/);
    expect((await failure(setup({ mail: "none", env: { NODE_ENV: "production" } }).service.start(FORM))).status).toBe(503);
    expect((await failure(setup({ mail: "fails" }).service.start(FORM))).status).toBe(503);
  });

  it("suggests a free address from the name, Georgian names included", async () => {
    const { service } = setup({ taken: ["aura", "aura-2"] });
    expect(await service.suggestAddress("აურა")).toEqual({ address: "aura-3", state: "available" });
    expect(await service.suggestAddress("Billing")).toEqual({ address: "billing-2", state: "available" });
    expect(await service.suggestAddress("!!!")).toEqual({ address: "", state: "invalid" });
  });

  it("checks a typed address", async () => {
    const { service } = setup({ taken: ["aura"] });
    expect((await service.checkAddress("Aura")).state).toBe("taken");
    expect((await service.checkAddress("aura-vake")).state).toBe("available");
    expect((await service.checkAddress("www")).state).toBe("reserved");
    expect((await service.checkAddress("აურა")).state).toBe("invalid");
  });
});
