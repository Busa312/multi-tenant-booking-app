import { NotFoundException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import type { PrismaService } from "../prisma/prisma.service.js";
import type { RedisService } from "../redis/redis.service.js";
import { TenantResolverService } from "./tenant-resolver.service.js";

interface TenantRow {
  id: string;
  subdomain: string;
  customDomain?: string;
  verified?: boolean;
  deleted?: boolean;
}

const setup = (tenants: TenantRow[], baseDomain: string | undefined = "book-it.ge") => {
  const findFirst = jest.fn(({ where }: { where: { subdomain?: string; customDomain?: string } }) =>
    Promise.resolve(
      tenants.find(
        (tenant) => !tenant.deleted && (where.customDomain ? tenant.customDomain === where.customDomain && tenant.verified : tenant.subdomain === where.subdomain),
      ) ?? null,
    ),
  );
  const cache = new Map<string, string>();
  const redis = {
    client: { get: async (key: string) => cache.get(key) ?? null, set: async (key: string, value: string) => void cache.set(key, value), del: async () => 1 },
  };
  const service = new TenantResolverService(
    redis as unknown as RedisService,
    { client: { tenant: { findFirst } } } as unknown as PrismaService,
    { get: () => baseDomain } as unknown as ConfigService,
  );
  return { resolve: (host: string) => service.resolveTenantIdByHost(host), findFirst };
};

describe("TenantResolverService.resolveTenantIdByHost", () => {
  it("finds a business by its subdomain on the platform's domain, and on localhost while developing", async () => {
    const { resolve } = setup([{ id: "aura", subdomain: "aura" }]);
    await expect(resolve("Aura.book-it.ge")).resolves.toBe("aura");
    await expect(resolve("aura.localhost:3000")).resolves.toBe("aura");
  });

  // R730: anyone can register an address, so it must mean nothing on someone else's domain
  it("never lets a registered address answer for another business's own domain", async () => {
    const { resolve } = setup([
      { id: "stranger", subdomain: "vakenails" },
      { id: "vake", subdomain: "vake-nails", customDomain: "vakenails.ge", verified: true },
    ]);
    await expect(resolve("vakenails.ge")).resolves.toBe("vake");
  });

  it("finds nobody on a domain that isn't verified, whatever its first part says", async () => {
    const { resolve } = setup([{ id: "booking", subdomain: "booking", customDomain: "booking.salon.ge", verified: false }]);
    await expect(resolve("booking.salon.ge")).rejects.toThrow(NotFoundException);
  });

  // R660
  it("doesn't find a deleted account", async () => {
    const { resolve } = setup([{ id: "aura", subdomain: "aura", deleted: true }]);
    await expect(resolve("aura.book-it.ge")).rejects.toThrow(NotFoundException);
  });

  it("asks the database once per host while the answer is cached", async () => {
    const { resolve, findFirst } = setup([{ id: "aura", subdomain: "aura" }]);
    await resolve("aura.book-it.ge");
    const asked = findFirst.mock.calls.length;
    await resolve("aura.book-it.ge");
    expect(findFirst).toHaveBeenCalledTimes(asked);
  });
});
