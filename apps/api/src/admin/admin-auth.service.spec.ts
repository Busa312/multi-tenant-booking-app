import { createHmac } from "node:crypto";
import { HttpException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcryptjs";
import type { ConfigService } from "@nestjs/config";
import { AdminAuthService, ADMIN_MFA_MAX_ATTEMPTS } from "./admin-auth.service.js";
import { AdminMfaService } from "./admin-mfa.service.js";
import { fakeAdminMfaPrisma } from "./admin-mfa.fake.js";
import { totpCode, totpStep } from "./totp.js";
import type { RedisService } from "../redis/redis.service.js";
import type { RateLimitService } from "../rate-limit/rate-limit.service.js";

const JWT_SECRET = "test-jwt-secret";
const EMAIL = "admin@platform.test";
const PASSWORD = "correct horse battery staple";
const HASH = bcrypt.hashSync(PASSWORD, 4);
const NOW = Date.UTC(2026, 11, 7, 12, 0, 0);

function setup(env: Record<string, string | undefined> = { ADMIN_EMAIL: EMAIL, ADMIN_PASSWORD_HASH: HASH }, allowed = true, mfaFake = fakeAdminMfaPrisma()) {
  const store = new Map<string, string>();
  const redis = {
    client: {
      set: jest.fn(async (key: string, value: string) => void store.set(key, value)),
      get: jest.fn(async (key: string) => store.get(key) ?? null),
      exists: jest.fn(async (key: string) => (store.has(key) ? 1 : 0)),
      del: jest.fn(async (key: string) => void store.delete(key)),
    },
  };
  const limits = { hit: jest.fn().mockResolvedValue({ allowed, retryAfterSeconds: allowed ? 0 : 60 }) };
  const config = {
    get: (key: string) => ({ JWT_SECRET, ...env })[key],
    getOrThrow: (key: string) => ({ JWT_SECRET, ...env })[key],
  } as unknown as ConfigService;
  const mfa = new AdminMfaService(config, mfaFake.prisma);
  const service = new AdminAuthService(config, redis as unknown as RedisService, limits as unknown as RateLimitService, mfa);
  return { service, redis, limits, store, mfaFake };
}

/** Password, then the setup: scans the QR code (reads the secret) and types the app's code. */
async function enrol(context: ReturnType<typeof setup>, at = NOW) {
  const { challengeToken, next } = await context.service.login({ email: EMAIL, password: PASSWORD });
  if (next.mfa !== "enroll") throw new Error("expected the setup step");
  const signedIn = await context.service.completeMfa(challengeToken, totpCode(next.secret, totpStep(at)), at);
  return { ...signedIn, secret: next.secret };
}

const sessionKeys = (store: Map<string, string>) => [...store.keys()].filter((key) => key.startsWith("admin-session:"));

// R430
describe("AdminAuthService", () => {
  it("doesn't exist without an admin configured", async () => {
    const { service } = setup({ ADMIN_EMAIL: undefined, ADMIN_PASSWORD_HASH: undefined });

    expect(service.enabled).toBe(false);
    await expect(service.login({ email: EMAIL, password: PASSWORD })).rejects.toThrow(NotFoundException);
  });

  it("refuses a wrong password or a wrong email with the same answer", async () => {
    const { service } = setup();

    await expect(service.login({ email: EMAIL, password: "nope" })).rejects.toThrow("Wrong email or password");
    await expect(service.login({ email: "someone@else.test", password: PASSWORD })).rejects.toThrow("Wrong email or password");
    await expect(service.login({ email: EMAIL, password: "nope" })).rejects.toThrow(UnauthorizedException);
  });

  it("stops every attempt once too many came in from anywhere", async () => {
    const { service, limits } = setup(undefined, false);

    const error = await service.login({ email: EMAIL, password: PASSWORD }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
    expect(limits.hit).toHaveBeenCalledWith("admin-login:all", expect.any(Number), 3600);
  });

  it("ends the session for good on sign-out", async () => {
    const context = setup();
    const { token } = await enrol(context);

    await context.service.logout(token);

    await expect(context.service.verify(token)).resolves.toBeNull();
  });

  it("never takes a CMS session — or any token not signed for the admin — as an admin one", async () => {
    const { service } = setup();
    const cmsToken = new JwtService({ secret: JWT_SECRET }).sign({ typ: "platform-admin", email: EMAIL, mfa: true }, { jwtid: "x" });

    await expect(service.verify(cmsToken)).resolves.toBeNull();
    await expect(service.verify("not-a-token")).resolves.toBeNull();
    await expect(service.verify(undefined)).resolves.toBeNull();
  });

  it("stops honouring sessions once the admin email changes", async () => {
    const first = setup();
    const { token } = await enrol(first);
    const changed = setup({ ADMIN_EMAIL: "new@platform.test", ADMIN_PASSWORD_HASH: HASH }, true, first.mfaFake);
    // the same Redis, a new configuration
    first.store.forEach((value, key) => changed.store.set(key, value));

    await expect(changed.service.verify(token)).resolves.toBeNull();
  });

  // R670: two-step sign-in
  describe("two-step sign-in (R670)", () => {
    it("signs no one in on the password alone", async () => {
      const { service, store } = setup();

      const { challengeToken } = await service.login({ email: " Admin@Platform.TEST ", password: PASSWORD });

      expect(sessionKeys(store)).toHaveLength(0);
      await expect(service.verify(challengeToken)).resolves.toBeNull();
    });

    it("sets 2FA up on the first sign-in: a QR code, then a code from the app, then the recovery codes once", async () => {
      const context = setup();
      const { next } = await context.service.login({ email: EMAIL, password: PASSWORD });
      expect(next).toMatchObject({ mfa: "enroll", qrCode: expect.stringMatching(/^data:image\/svg\+xml;base64,/) });
      if (next.mfa !== "enroll") return;
      expect(next.otpauthUrl).toContain(`secret=${next.secret}`);

      const { challengeToken } = await context.service.login({ email: EMAIL, password: PASSWORD });
      // A new sign-in, a new secret: the first QR code was never confirmed.
      const signedIn = await context.service.completeMfa(challengeToken, totpCode(next.secret, totpStep(NOW)), NOW).catch((error: unknown) => error);
      expect(signedIn).toBeInstanceOf(UnauthorizedException);

      const { token, result } = await enrol(context);
      expect(result.recoveryCodes).toHaveLength(10);
      await expect(context.service.verify(token)).resolves.toMatchObject({ email: EMAIL });
    });

    it("asks for a code from the app once it's set up, and a code works once", async () => {
      const context = setup();
      const { secret } = await enrol(context);
      const later = NOW + 5 * 60_000;
      const code = totpCode(secret, totpStep(later));

      const first = await context.service.login({ email: EMAIL, password: PASSWORD });
      expect(first.next).toEqual({ mfa: "verify" });
      const { token, result } = await context.service.completeMfa(first.challengeToken, code, later);
      expect(result).toEqual({ recoveryCodesLeft: 10, usedRecoveryCode: false });
      await expect(context.service.verify(token)).resolves.toMatchObject({ email: EMAIL });

      const second = await context.service.login({ email: EMAIL, password: PASSWORD });
      await expect(context.service.completeMfa(second.challengeToken, code, later)).rejects.toThrow("Wrong code");
    });

    it("takes a recovery code instead of the app, and says how many are left", async () => {
      const context = setup();
      const { result: setupResult } = await enrol(context);
      const { challengeToken } = await context.service.login({ email: EMAIL, password: PASSWORD });

      const { result } = await context.service.completeMfa(challengeToken, setupResult.recoveryCodes?.[0], NOW);

      expect(result).toEqual({ recoveryCodesLeft: 9, usedRecoveryCode: true });
    });

    it(`ends the challenge after ${ADMIN_MFA_MAX_ATTEMPTS} wrong codes: back to the password`, async () => {
      const context = setup();
      const { secret } = await enrol(context);
      const { challengeToken } = await context.service.login({ email: EMAIL, password: PASSWORD });

      for (let attempt = 0; attempt < ADMIN_MFA_MAX_ATTEMPTS; attempt++) {
        await expect(context.service.completeMfa(challengeToken, "000000", NOW)).rejects.toThrow("Wrong code");
      }
      const later = NOW + 60_000;
      await expect(context.service.completeMfa(challengeToken, totpCode(secret, totpStep(later)), later)).rejects.toThrow("Sign in again");
    });

    it("opens one session per challenge", async () => {
      const context = setup();
      const { secret } = await enrol(context);
      const { challengeToken } = await context.service.login({ email: EMAIL, password: PASSWORD });
      await context.service.completeMfa(challengeToken, totpCode(secret, totpStep(NOW + 30_000)), NOW + 30_000);

      await expect(context.service.completeMfa(challengeToken, totpCode(secret, totpStep(NOW + 60_000)), NOW + 60_000)).rejects.toThrow(
        "Sign in again",
      );
    });

    it("never takes a session token, or nothing, as a challenge", async () => {
      const context = setup();
      const { token, secret } = await enrol(context);
      const code = totpCode(secret, totpStep(NOW + 30_000));

      await expect(context.service.completeMfa(token, code, NOW + 30_000)).rejects.toThrow("Sign in again");
      await expect(context.service.completeMfa(undefined, code, NOW + 30_000)).rejects.toThrow("Sign in again");
    });

    it("refuses sessions signed before two-step sign-in existed", async () => {
      const context = setup();
      const { token } = await enrol(context);
      const claims = new JwtService().decode<{ jti: string }>(token);
      // The same key, a session without the second step (as issued before R670).
      const key = createHmac("sha256", JWT_SECRET).update("platform-admin").digest("hex");
      const old = new JwtService({ secret: key }).sign({ typ: "platform-admin", email: EMAIL }, { jwtid: claims.jti });

      await expect(context.service.verify(old)).resolves.toBeNull();
    });

    it("makes new recovery codes only with a code from the app", async () => {
      const context = setup();
      const { secret, result } = await enrol(context);

      await expect(context.service.regenerateRecoveryCodes(result.recoveryCodes?.[0], NOW)).rejects.toThrow(UnauthorizedException);
      const later = NOW + 30_000;
      await expect(context.service.regenerateRecoveryCodes(totpCode(secret, totpStep(later)), later)).resolves.toHaveLength(10);
    });
  });
});
