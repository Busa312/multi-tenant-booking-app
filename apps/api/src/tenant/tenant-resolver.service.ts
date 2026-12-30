import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { siteSubdomain } from "../common/tenant-url.js";
import { RedisService } from "../redis/redis.service.js";
import { PrismaService } from "../prisma/prisma.service.js";

const DOMAIN_CACHE_TTL_SECONDS = 300;
const DOMAIN_CACHE_KEY = (host: string) => `domain:${host}`;

/** `login_tenant_ids` stops here: each business costs a sign-in one password check. */
const MAX_LOGIN_BUSINESSES = 20;

/**
 * Host header -> tenant_id, per system_design.md §7/§8: Redis first (hot path
 * for every public-site request), falling back to Postgres on a cache miss
 * and repopulating the cache. Handles both subdomains and verified custom
 * domains identically — the caller only ever passes a hostname.
 */
@Injectable()
export class TenantResolverService {
  private readonly logger = new Logger(TenantResolverService.name);

  constructor(
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    if (!config.get<string>("PUBLIC_SITE_BASE_DOMAIN")) {
      this.logger.error("PUBLIC_SITE_BASE_DOMAIN isn't set: booking sites are only found on localhost and on their own domains");
    }
  }

  async resolveTenantIdByHost(host: string): Promise<string> {
    const hostname = host.split(":")[0]!.toLowerCase();

    const cached = await this.redis.client.get(DOMAIN_CACHE_KEY(hostname));
    if (cached) {
      return cached;
    }

    const tenant = await this.findTenantByHost(hostname);

    if (!tenant) {
      throw new NotFoundException(`No tenant found for host "${hostname}"`);
    }

    await this.redis.client.set(DOMAIN_CACHE_KEY(hostname), tenant.id, "EX", DOMAIN_CACHE_TTL_SECONDS);
    return tenant.id;
  }

  /**
   * A business's own verified domain comes first, and a subdomain counts only
   * directly under the platform's domain: anyone can register an address
   * (R730), so "vakenails" must never answer for someone else's vakenails.ge.
   */
  private async findTenantByHost(hostname: string): Promise<{ id: string } | null> {
    // R660: a deleted account's booking site is gone at once.
    const live = { deletionRequestedAt: null };
    const byDomain = await this.prisma.client.tenant.findFirst({
      where: { customDomain: hostname, domainVerifiedAt: { not: null }, ...live },
      select: { id: true },
    });
    if (byDomain) return byDomain;
    const subdomain = siteSubdomain(hostname, this.config.get<string>("PUBLIC_SITE_BASE_DOMAIN"));
    return subdomain ? this.prisma.client.tenant.findFirst({ where: { subdomain, ...live }, select: { id: true } }) : null;
  }

  async invalidate(host: string): Promise<void> {
    await this.redis.client.del(DOMAIN_CACHE_KEY(host.toLowerCase()));
  }

  /**
   * R710: the businesses with an active login for this email — those it owns
   * first, then staff logins from the oldest, so logins a stranger adds for
   * someone's email never push out that person's own. CMS login has no host
   * and no session to tell the tenant from.
   * `tenant_user` is under RLS, so this asks the one database function that may
   * look across tenants (`login_tenant_ids`), which answers with ids only; the
   * caller reads each login inside that tenant's own context.
   * Not cached — login is nowhere near the request volume of public-site pages.
   */
  async resolveTenantIdsByLoginEmail(email: string): Promise<string[]> {
    if (!email) return [];
    const rows = await this.prisma.client.$queryRaw<{ tenant_id: string }[]>`SELECT tenant_id FROM login_tenant_ids(${email})`;
    if (rows.length >= MAX_LOGIN_BUSINESSES) this.logger.warn(`an email has logins at ${MAX_LOGIN_BUSINESSES} businesses or more; the rest weren't looked at`);
    return rows.map((row) => row.tenant_id);
  }
}
