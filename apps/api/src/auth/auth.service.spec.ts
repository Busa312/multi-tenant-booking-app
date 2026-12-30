import { createHash } from "crypto";
import { BadRequestException, HttpException, UnauthorizedException } from "@nestjs/common";
import * as bcrypt from "bcryptjs";
import type { ConfigService } from "@nestjs/config";
import type { JwtService } from "@nestjs/jwt";
import type { Prisma } from "../../generated/prisma/index.js";
import { AuthService, revokedSessionKey, validatePassword } from "./auth.service.js";
import type { PrismaService } from "../prisma/prisma.service.js";
import type { RedisService } from "../redis/redis.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import type { TenantResolverService } from "../tenant/tenant-resolver.service.js";
import type { MailService } from "../notifications/mail.service.js";
import type { RateLimitService } from "../rate-limit/rate-limit.service.js";

const TENANT_ID = "11111111-1111-1111-1111-111111111111";
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const OTHER_TENANT_ID = "22222222-2222-2222-2222-222222222222";
const HASH = bcrypt.hashSync("correct horse battery", 4);

const user = (overrides: Record<string, unknown> = {}) => ({
  id: "u1",
  tenantId: TENANT_ID,
  email: "owner@demo.local",
  passwordHash: HASH,
  role: "owner",
  professionalId: null,
  isActive: true,
  sessionVersion: 3,
  ...overrides,
});

interface Overrides {
  /** The one business's login; `null` = the email has a business but the login is gone by the time it's read. */
  user?: ReturnType<typeof user> | null;
  /** No business has a login with this email. */
  unknownEmail?: boolean;
  limitAllowed?: boolean;
}

const setup = (overrides: Overrides = {}) => {
  const tx = {
    tenant: { findUnique: jest.fn().mockResolvedValue({ name: "Salon <Vake>", subdomain: "vake" }) },
    tenantUser: {
      findFirst: jest.fn().mockResolvedValue(overrides.user === undefined ? user() : overrides.user),
      update: jest.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ ...user(), ...data, sessionVersion: 4 })),
    },
  };
  const prisma = {
    forTenant: jest.fn((fn: (tx: Prisma.TransactionClient) => Promise<unknown>) => fn(tx as unknown as Prisma.TransactionClient)),
  } as unknown as PrismaService;
  const jwt = {
    signAsync: jest.fn().mockResolvedValue("signed"),
    decode: jest.fn().mockReturnValue({ exp: 2_000_000_000 }),
    verifyAsync: jest.fn(),
  };
  const tenantContext = { update: jest.fn(), runWithTenant: jest.fn((_id: string, fn: () => Promise<unknown>) => fn()) };
  const tenantResolver = { resolveTenantIdsByLoginEmail: jest.fn().mockResolvedValue(overrides.unknownEmail ? [] : [TENANT_ID]) };
  const limits = {
    hit: jest.fn().mockResolvedValue({ allowed: overrides.limitAllowed ?? true, retryAfterSeconds: 600 }),
    reset: jest.fn().mockResolvedValue(undefined),
  };
  const redis = { client: { set: jest.fn().mockResolvedValue("OK") } };
  const mail = { send: jest.fn().mockResolvedValue(true) };
  const config = { get: jest.fn((key: string) => (key === "CMS_URL" ? "https://cms.example.com/" : undefined)) };

  const service = new AuthService(
    prisma,
    jwt as unknown as JwtService,
    tenantContext as unknown as TenantContextService,
    tenantResolver as unknown as TenantResolverService,
    limits as unknown as RateLimitService,
    redis as unknown as RedisService,
    mail as unknown as MailService,
    config as unknown as ConfigService,
  );
  return { service, tx, jwt, limits, redis, mail, tenantResolver };
};

const login = { email: " Owner@Demo.local ", password: "correct horse battery" };

describe("login", () => {
  it("signs a session carrying the user's session version and a fresh session id (R320)", async () => {
    const { service, jwt } = setup();

    await expect(service.login(login)).resolves.toEqual({
      token: "signed",
      // What the CMS gets: who and until when — never the token
      session: {
        userId: "u1",
        tenantId: TENANT_ID,
        role: "owner",
        professionalId: null,
        expiresAt: new Date(2_000_000_000 * 1000).toISOString(),
      },
    });

    const [claims, options] = jwt.signAsync.mock.calls[0] as [Record<string, unknown>, { jwtid: string }];
    expect(claims).toMatchObject({ sub: "u1", tenantId: TENANT_ID, role: "owner", sv: 3 });
    expect(options.jwtid).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("counts every attempt against the account before checking it, and a right password clears the count (R330)", async () => {
    const { service, limits } = setup();

    await expect(service.login({ ...login, password: "wrong" })).rejects.toThrow(UnauthorizedException);
    expect(limits.hit).toHaveBeenCalledWith(`login-fail:${TENANT_ID}:${sha256("owner@demo.local")}`, 5, 900);
    expect(limits.reset).not.toHaveBeenCalled();

    await service.login(login);
    expect(limits.reset).toHaveBeenCalledWith(`login-fail:${TENANT_ID}:${sha256("owner@demo.local")}`);
  });

  // Count-then-check: simultaneous guesses can't all slip in under the limit
  it("refuses once the count is spent — without even looking the account up", async () => {
    const { service, tx } = setup({ limitAllowed: false });

    const error = await service.login(login).catch((e: unknown) => e);

    expect((error as HttpException).getStatus()).toBe(429);
    expect(tx.tenantUser.findFirst).not.toHaveBeenCalled();
  });

  it("answers an unknown account exactly like a wrong password", async () => {
    const unknownUser = await setup({ user: null }).service.login(login).catch((e: Error) => e.message);
    const unknownEmail = await setup({ unknownEmail: true }).service.login(login).catch((e: Error) => e.message);
    const wrongPassword = await setup().service.login({ ...login, password: "nope" }).catch((e: Error) => e.message);

    expect(new Set([unknownUser, unknownEmail, wrongPassword]).size).toBe(1);
  });
});

// R710: the business is found from the email
describe("login without naming the business", () => {
  const PASSWORD = "correct horse battery";
  const FAILURES_MAX = 5;

  /** Real tenant context and a counter that counts, so each login is only reachable inside its own business. */
  const businesses = (logins: { tenantId: string; password: string; name: string; deleted?: boolean }[]) => {
    const context = new TenantContextService();
    const rows = logins.map((entry, index) => ({
      ...entry,
      user: user({ id: `u${index + 1}`, tenantId: entry.tenantId, passwordHash: bcrypt.hashSync(entry.password, 4) }),
    }));
    const current = () => rows.find((row) => row.tenantId === context.current.tenantId);
    const update = jest.fn((_: { where: { id: string }; data: Record<string, unknown> }) => Promise.resolve({}));
    const tx = {
      tenantUser: {
        findFirst: jest.fn(({ where }: { where: { tenantId: string } }) =>
          Promise.resolve(where.tenantId === context.current.tenantId ? (current()?.user ?? null) : null),
        ),
        update,
      },
      tenant: {
        findUnique: jest.fn(() =>
          Promise.resolve({
            name: current()?.name,
            subdomain: current()?.name.toLowerCase(),
            deletionRequestedAt: current()?.deleted ? new Date("2026-12-07T10:00:00Z") : null,
          }),
        ),
      },
    };
    const counts = new Map<string, number>();
    const seen = new Set<string>();
    const limits = {
      hit: jest.fn((key: string, max: number) => {
        const count = (counts.get(key) ?? 0) + 1;
        counts.set(key, count);
        return Promise.resolve({ allowed: count <= max, retryAfterSeconds: 600 });
      }),
      reset: jest.fn((key: string) => Promise.resolve(void counts.delete(key))),
      takeBack: (key: string) => Promise.resolve(void counts.set(key, (counts.get(key) ?? 1) - 1)),
      firstInWindow: (key: string) => {
        const first = !seen.has(key);
        seen.add(key);
        return Promise.resolve(first);
      },
    };
    const jwt = { signAsync: jest.fn().mockResolvedValue("signed"), decode: jest.fn().mockReturnValue({ exp: 2_000_000_000 }) };
    const mail = { send: jest.fn().mockResolvedValue(true) };
    const service = new AuthService(
      { forTenant: (fn: (client: typeof tx) => unknown) => fn(tx) } as unknown as PrismaService,
      jwt as unknown as JwtService,
      context,
      { resolveTenantIdsByLoginEmail: (email: string) => Promise.resolve(email === "owner@demo.local" ? rows.map((row) => row.tenantId) : []) } as unknown as TenantResolverService,
      limits as unknown as RateLimitService,
      {} as RedisService,
      mail as unknown as MailService,
      { get: () => "https://cms.example.com" } as unknown as ConfigService,
    );
    const setPassword = (tenantId: string, password: string) => {
      const row = rows.find((candidate) => candidate.tenantId === tenantId);
      if (row) row.user.passwordHash = bcrypt.hashSync(password, 4);
    };
    return { service, jwt, mail, update, setPassword };
  };
  const vake = { tenantId: TENANT_ID, name: "Vake", password: PASSWORD };
  const saburtalo = { tenantId: OTHER_TENANT_ID, name: "Saburtalo", password: PASSWORD };
  const statusOf = (attempt: Promise<unknown>) => attempt.then(() => 200, (error: HttpException) => error.getStatus());

  it("asks which business when the password fits several, and signs no one in yet", async () => {
    const { service, jwt, update } = businesses([vake, saburtalo]);

    await expect(service.login(login)).resolves.toEqual({
      businesses: [
        { tenantId: TENANT_ID, name: "Vake", subdomain: "vake" },
        { tenantId: OTHER_TENANT_ID, name: "Saburtalo", subdomain: "saburtalo" },
      ],
    });
    expect(jwt.signAsync).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("opens the chosen one", async () => {
    const { service } = businesses([vake, saburtalo]);

    await expect(service.login({ ...login, tenantId: OTHER_TENANT_ID })).resolves.toMatchObject({
      session: { userId: "u2", tenantId: OTHER_TENANT_ID },
    });
  });

  it("goes straight in when the password fits only one of them", async () => {
    const { service } = businesses([{ ...vake, password: "another password" }, saburtalo]);

    await expect(service.login(login)).resolves.toMatchObject({ session: { tenantId: OTHER_TENANT_ID } });
  });

  it("never lists the businesses for a wrong password", async () => {
    const { service } = businesses([vake, saburtalo]);

    const error = await service.login({ ...login, password: "nope" }).catch((caught: unknown) => caught);

    expect((error as HttpException).getStatus()).toBe(401);
    expect(JSON.stringify((error as HttpException).getResponse())).not.toMatch(/vake|saburtalo/i);
  });

  it("refuses a business this email has no login at, whatever the password", async () => {
    const { service } = businesses([vake]);

    await expect(service.login({ ...login, tenantId: OTHER_TENANT_ID })).rejects.toThrow(UnauthorizedException);
  });

  // R330: someone can give a stranger's email a login in their own business, with a password they know
  it("signing in at one business doesn't clear the guesses counted at another", async () => {
    const { service } = businesses([{ ...vake, password: "victim's password" }, { ...saburtalo, password: "attacker's own" }]);

    for (let guess = 1; guess <= FAILURES_MAX - 1; guess++) {
      expect(await statusOf(service.login({ ...login, password: `guess ${guess}` }))).toBe(401);
    }
    await service.login({ ...login, password: "attacker's own" }); // clears its own count only
    // The victim's login is locked now: even the right password isn't tried
    expect(await statusOf(service.login({ ...login, password: "victim's password" }))).toBe(429);
  });

  // R330: the password of one of their businesses isn't a guess at the other, however often they sign in
  it("signing in at one business many times doesn't lock the other, whose password differs", async () => {
    const { service } = businesses([{ ...vake, password: "password at vake" }, { ...saburtalo, password: "password at saburtalo" }]);

    for (let i = 0; i < FAILURES_MAX * 2; i++) {
      expect(await statusOf(service.login({ ...login, password: "password at vake" }))).toBe(200);
    }
    expect(await statusOf(service.login({ ...login, password: "password at saburtalo" }))).toBe(200);
  });

  // …but it is one when the login is a stranger's, given a new password for every guess at the real one
  it("counts each new password of the login that fits as a guess at the others", async () => {
    const { service, setPassword } = businesses([{ ...vake, password: "victim's password" }, saburtalo]);

    for (let guess = 1; guess <= FAILURES_MAX; guess++) {
      setPassword(OTHER_TENANT_ID, `guess ${guess}`);
      await service.login({ ...login, password: `guess ${guess}` });
    }
    expect(await statusOf(service.login({ ...login, password: "victim's password" }))).toBe(429);
  });

  it("locks an email nobody has exactly like a real one", async () => {
    const attempts = async (email: string) => {
      const { service } = businesses([vake]);
      const answers: number[] = [];
      for (let i = 0; i <= FAILURES_MAX; i++) answers.push(await statusOf(service.login({ email, password: "nope" })));
      return answers;
    };

    expect(await attempts("nobody@example.ge")).toEqual(await attempts(login.email));
  });

  // R660
  it("a deleted business doesn't get in the way of one that's still there", async () => {
    const { service } = businesses([{ ...vake, deleted: true }, saburtalo]);

    await expect(service.login(login)).resolves.toMatchObject({ session: { tenantId: OTHER_TENANT_ID } });
  });

  it("emails one reset link per business, each naming its own (R310)", async () => {
    const { service, mail } = businesses([vake, saburtalo]);

    await service.forgotPassword({ email: "Owner@demo.local", locale: "en" });

    const sent = mail.send.mock.calls.map(([message]) => message as { content: { subject: string; text: string } });
    expect(sent.map((message) => message.content.subject)).toEqual(["Reset your password · Vake", "Reset your password · Saburtalo"]);
    expect(sent[0]?.content.text).toContain(`/reset-password/${TENANT_ID}/`);
    expect(sent[1]?.content.text).toContain(`/reset-password/${OTHER_TENANT_ID}/`);
  });
});

// R310
describe("forgot password", () => {
  it("stores only the token's hash, for 30 minutes, and emails the link to the account's address", async () => {
    const { service, tx, mail } = setup();

    await service.forgotPassword({ email: "owner@demo.local", locale: "en" });

    const data = tx.tenantUser.update.mock.calls[0]?.[0]?.data as { passwordResetTokenHash: string; passwordResetExpiresAt: Date };
    const sent = mail.send.mock.calls[0]?.[0] as { to: string; content: { subject: string; text: string } };
    const resetUrl = sent.content.text.match(/https:\/\/cms\.example\.com\/reset-password\/\S+/)?.[0] ?? "";
    const token = resetUrl.split("/").at(-1) ?? "";
    expect(sent.to).toBe("owner@demo.local");
    expect(resetUrl.startsWith(`https://cms.example.com/reset-password/${TENANT_ID}/`)).toBe(true);
    expect(data.passwordResetTokenHash).toBe(sha256(token));
    expect(data.passwordResetExpiresAt.getTime() - Date.now()).toBeGreaterThan(29 * 60_000);
    // Names the salon, in the CMS's language
    expect(sent.content.subject).toBe("Reset your password · Salon <Vake>");
  });

  it("writes the email in Georgian unless the CMS was showing English", async () => {
    const { service, mail } = setup();

    await service.forgotPassword({ email: "owner@demo.local" });

    const sent = mail.send.mock.calls[0]?.[0] as { content: { subject: string } };
    expect(sent.content.subject).toMatch(/^პაროლის აღდგენა/);
  });

  it.each([
    ["no such account", { unknownEmail: true }],
    ["a login turned off meanwhile", { user: null }],
    ["too many requests for the account", { limitAllowed: false }],
  ])("resolves silently and sends nothing when there's %s", async (_label, overrides) => {
    const { service, mail } = setup(overrides as Overrides);

    await expect(service.forgotPassword({ email: "x@y.z" })).resolves.toBeUndefined();
    expect(mail.send).not.toHaveBeenCalled();
  });
});

describe("reset password", () => {
  it("sets the password, uses up the token and ends every older session", async () => {
    const { service, tx } = setup();

    await service.resetPassword({ tenantId: TENANT_ID, token: "t0ken", password: "a much better one" });

    expect(tx.tenantUser.findFirst.mock.calls[0]?.[0]?.where).toMatchObject({ passwordResetTokenHash: sha256("t0ken") });
    const data = tx.tenantUser.update.mock.calls[0]?.[0]?.data as Record<string, unknown>;
    expect(await bcrypt.compare("a much better one", data.passwordHash as string)).toBe(true);
    expect(data).toMatchObject({ passwordResetTokenHash: null, passwordResetExpiresAt: null, sessionVersion: { increment: 1 } });
  });

  it("refuses an unknown or expired token", async () => {
    const { service } = setup({ user: null });

    await expect(service.resetPassword({ tenantId: TENANT_ID, token: "x", password: "long enough pass" })).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it("refuses a tenant id that isn't one, before any query", async () => {
    const { service, tx } = setup();

    await expect(service.resetPassword({ tenantId: "nope", token: "x", password: "long enough pass" })).rejects.toThrow(
      UnauthorizedException,
    );
    expect(tx.tenantUser.findFirst).not.toHaveBeenCalled();
  });
});

describe("password rules", () => {
  it.each(["short", "x".repeat(73), "ა".repeat(25)])("refuses %p", (password) => {
    expect(() => validatePassword(password)).toThrow(BadRequestException);
  });

  it("accepts ten characters up to 72 bytes", () => {
    expect(validatePassword("ten chars!")).toBe("ten chars!");
  });
});

// R320
describe("logout from a cookie", () => {
  it("revokes a token that still verifies", async () => {
    const { service, jwt, redis } = setup();
    jwt.verifyAsync.mockResolvedValue({ sub: "u1", tenantId: TENANT_ID, role: "owner", jti: "s9", sv: 3, iat: 0, exp: Math.floor(Date.now() / 1000) + 60 });

    await service.logoutToken("live.jwt");

    expect(redis.client.set.mock.calls[0]?.[0]).toBe(revokedSessionKey("s9"));
  });

  it("does nothing — and doesn't fail — for a token that's dead, forged or missing", async () => {
    const { service, jwt, redis } = setup();
    jwt.verifyAsync.mockRejectedValue(new Error("invalid signature"));

    await expect(service.logoutToken("forged.jwt")).resolves.toBeUndefined();
    await expect(service.logoutToken(undefined)).resolves.toBeUndefined();
    expect(redis.client.set).not.toHaveBeenCalled();
  });
});

describe("logout", () => {
  const claims = { sub: "u1", tenantId: TENANT_ID, role: "owner" as const, jti: "s1", sv: 3, iat: 0, exp: 0 };

  it("revokes this session until the token would have expired anyway", async () => {
    const { service, redis } = setup();
    const exp = Math.floor(Date.now() / 1000) + 600;

    await service.logout({ ...claims, exp });

    const [key, , mode, ttl] = redis.client.set.mock.calls[0] as [string, string, string, number];
    expect(key).toBe(revokedSessionKey("s1"));
    expect(mode).toBe("EX");
    expect(ttl).toBeGreaterThan(590);
  });

  it("ends every session of the user if Redis can't take the note — logout never silently does nothing", async () => {
    const { service, redis, tx } = setup();
    redis.client.set.mockRejectedValue(new Error("down"));

    await service.logout({ ...claims, exp: Math.floor(Date.now() / 1000) + 600 });

    expect(tx.tenantUser.update).toHaveBeenCalledWith({ where: { id: "u1" }, data: { sessionVersion: { increment: 1 } } });
  });
});

// R660: a deleted account lets no one in
describe("a deleted account", () => {
  const deleted = (setupResult: ReturnType<typeof setup>) =>
    setupResult.tx.tenant.findUnique.mockResolvedValue({ name: "Salon", deletionRequestedAt: new Date("2026-12-07T10:00:00Z") });

  it("tells someone with the right password that it was deleted, and when it will be erased — and signs no one in", async () => {
    const context = setup();
    deleted(context);

    const error = await context.service.login(login).catch((caught: unknown) => caught);

    expect((error as HttpException).getStatus()).toBe(403);
    expect((error as HttpException).getResponse()).toMatchObject({ code: "account_deleted", eraseAt: "2027-01-06T10:00:00.000Z" });
    expect(context.jwt.signAsync).not.toHaveBeenCalled();
  });

  it("still answers a wrong password as a wrong password (nothing about the account)", async () => {
    const context = setup();
    deleted(context);

    await expect(context.service.login({ ...login, password: "nope" })).rejects.toThrow(UnauthorizedException);
  });

  it("sends no password-reset email", async () => {
    const context = setup();
    deleted(context);

    await context.service.forgotPassword({ email: "owner@demo.local" });

    expect(context.mail.send).not.toHaveBeenCalled();
  });

  it("takes no reset link: the password stays as it was", async () => {
    const context = setup();
    deleted(context);

    await expect(
      context.service.resetPassword({ tenantId: TENANT_ID, token: "t", password: "a new password 1" }),
    ).rejects.toMatchObject({ status: 403 });
    expect(context.tx.tenantUser.update).not.toHaveBeenCalled();
  });
});
