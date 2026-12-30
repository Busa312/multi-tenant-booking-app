import { randomUUID } from "node:crypto";
import * as bcrypt from "bcryptjs";
import type { ConfigService } from "@nestjs/config";
import type { JwtService } from "@nestjs/jwt";
import type { PrismaClient } from "../../generated/prisma/index.js";
import type { MailService } from "../notifications/mail.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { RateLimitService } from "../rate-limit/rate-limit.service.js";
import type { RedisService } from "../redis/redis.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { TenantResolverService } from "../tenant/tenant-resolver.service.js";
import { createTenant, dropTenant, ownerClient, type TenantFixture } from "../testing/integration-fixtures.js";
import { AuthService } from "./auth.service.js";

/**
 * R710: signing in by email alone, against the real policies — the one lookup
 * that may cross tenants finds the business and nothing more.
 */
describe("Sign-in by email (integration)", () => {
  const EMAIL = `it-${randomUUID()}@example.ge`;
  const PASSWORD = "correct horse battery";
  let owner: PrismaClient;
  let prisma: PrismaService;
  let resolver: TenantResolverService;
  let auth: AuthService;
  let a: TenantFixture;
  let b: TenantFixture;

  const addLogin = (
    tenantId: string,
    data: { password?: string; lastLoginAt?: Date; createdAt?: Date; isActive?: boolean; role?: "owner" | "professional" } = {},
  ) =>
    owner.tenantUser.create({
      data: {
        tenantId,
        email: EMAIL,
        role: data.role ?? "professional",
        ...(data.createdAt ? { createdAt: data.createdAt } : {}),
        passwordHash: bcrypt.hashSync(data.password ?? PASSWORD, 4),
        lastLoginAt: data.lastLoginAt ?? null,
        isActive: data.isActive ?? true,
      },
    });

  beforeAll(async () => {
    owner = ownerClient();
    const context = new TenantContextService();
    prisma = new PrismaService(context);
    await prisma.onModuleInit();
    resolver = new TenantResolverService({} as RedisService, prisma, { get: () => "book-it.ge" } as unknown as ConfigService);
    auth = new AuthService(
      prisma,
      { signAsync: async () => "signed", decode: () => ({ exp: 2_000_000_000 }) } as unknown as JwtService,
      context,
      resolver,
      { hit: async () => ({ allowed: true, retryAfterSeconds: 0 }), reset: async () => undefined, takeBack: async () => undefined, firstInWindow: async () => true } as unknown as RateLimitService,
      {} as RedisService,
      {} as MailService,
      {} as ConfigService,
    );
    a = await createTenant(owner, "login-a");
    b = await createTenant(owner, "login-b");
  });

  afterEach(() => owner.tenantUser.deleteMany({ where: { email: EMAIL } }));

  afterAll(async () => {
    await dropTenant(owner, a.tenantId);
    await dropTenant(owner, b.tenantId);
    await prisma.onModuleDestroy();
    await owner.$disconnect();
  });

  it("signs in to the one business that has this login", async () => {
    await addLogin(b.tenantId);

    await expect(auth.login({ email: EMAIL.toUpperCase(), password: PASSWORD })).resolves.toMatchObject({
      session: { tenantId: b.tenantId },
    });
  });

  it("lists both businesses when the password fits both, then opens the chosen one", async () => {
    await addLogin(a.tenantId, { lastLoginAt: new Date() });
    await addLogin(b.tenantId);

    const choice = await auth.login({ email: EMAIL, password: PASSWORD });
    expect(choice).toMatchObject({ businesses: [{ tenantId: a.tenantId }, { tenantId: b.tenantId }] });
    await expect(auth.login({ email: EMAIL, password: PASSWORD, tenantId: b.tenantId })).resolves.toMatchObject({
      session: { tenantId: b.tenantId },
    });
  });

  it("finds no login that's turned off", async () => {
    await addLogin(a.tenantId, { isActive: false });
    await addLogin(b.tenantId);
    expect(await resolver.resolveTenantIdsByLoginEmail(EMAIL)).toEqual([b.tenantId]);
  });

  it("puts the businesses the email owns first, the last used before the others", async () => {
    await addLogin(a.tenantId, { role: "owner" });
    await addLogin(b.tenantId, { role: "owner", lastLoginAt: new Date() });
    expect(await resolver.resolveTenantIdsByLoginEmail(EMAIL)).toEqual([b.tenantId, a.tenantId]);
  });

  // R730: anyone can register businesses and give someone else's email a login in each
  it("keeps a person's own logins in reach however many a stranger adds for their email", async () => {
    const strangers: TenantFixture[] = [];
    try {
      for (let i = 0; i < 20; i++) strangers.push(await createTenant(owner, `crowd-${i}`));
      await addLogin(a.tenantId, { role: "owner" });
      // A stylist's: invited to a real business before the stranger came along
      await addLogin(b.tenantId, { createdAt: new Date(Date.now() - 86_400_000) });
      for (const stranger of strangers) await addLogin(stranger.tenantId, { password: "the stranger's", lastLoginAt: new Date() });

      const found = await resolver.resolveTenantIdsByLoginEmail(EMAIL);
      expect(found).toHaveLength(20);
      expect(found.slice(0, 2)).toEqual([a.tenantId, b.tenantId]);
      await expect(auth.login({ email: EMAIL, password: PASSWORD, tenantId: a.tenantId })).resolves.toMatchObject({ session: { tenantId: a.tenantId } });
    } finally {
      for (const stranger of strangers) await dropTenant(owner, stranger.tenantId);
    }
  });

  it("leaves the logins themselves out of reach without a business", async () => {
    await addLogin(a.tenantId);

    expect(await prisma.client.tenantUser.findMany({ where: { email: EMAIL } })).toEqual([]);
    const [row] = await prisma.client.$queryRaw<Record<string, unknown>[]>`SELECT * FROM login_tenant_ids(${EMAIL})`;
    expect(Object.keys(row ?? {})).toEqual(["tenant_id"]);
  });
});
