import { createHash, randomBytes, randomUUID } from "crypto";
import { BadRequestException, ForbiddenException, Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcryptjs";
import type {
  ForgotPasswordRequest,
  JwtClaims,
  LoginBusinessChoice,
  LoginRequest,
  CmsSession,
  ResetPasswordRequest,
  SetPasswordRequest,
} from "@booking/shared-types";
import { PrismaService } from "../prisma/prisma.service.js";
import { RedisService } from "../redis/redis.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { TenantResolverService } from "../tenant/tenant-resolver.service.js";
import { MailService } from "../notifications/mail.service.js";
import { passwordResetEmail, toMailLang } from "../notifications/mail-templates.js";
import { cmsBaseUrl } from "../common/cms-url.js";
import { normalizeLoginEmail } from "../common/login-email.js";
import { RateLimitService } from "../rate-limit/rate-limit.service.js";
import { tooManyRequests } from "../rate-limit/rate-limit.guard.js";
import { MAX_PASSWORD_BYTES, MIN_PASSWORD_LENGTH } from "../booking/booking-rules.js";
import { serializeEraseAt } from "../common/serializers.js";

const INVALID_LOGIN = "Invalid email or password";

// R330: per account (business + email), on top of the per-address limit on the
// route. Failures only — a correct password clears the count.
const LOGIN_FAILURES_MAX = 5;
const LOGIN_FAILURES_WINDOW_SECONDS = 15 * 60;

// R310
const RESET_TOKEN_TTL_MS = 30 * 60_000;
const RESET_REQUESTS_PER_ACCOUNT = 3;
const RESET_REQUESTS_WINDOW_SECONDS = 60 * 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Compared against when there's no user, so "no such account" takes as long
// as "wrong password" — the timing mustn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync("timing-equaliser", 10);

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** R310: the rules every new password meets — the CMS checks the same ones first. */
export function validatePassword(password: unknown): string {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw new BadRequestException(`password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    throw new BadRequestException(`password must be at most ${MAX_PASSWORD_BYTES} bytes`);
  }
  return password;
}

interface SessionUser {
  id: string;
  tenantId: string;
  role: JwtClaims["role"];
  professionalId: string | null;
  sessionVersion: number;
}

interface LoginMatch {
  user: SessionUser & { email: string; passwordHash: string };
  tenant: { name: string; subdomain: string; deletionRequestedAt: Date | null };
}

/** R330: one business's login; `null` for an email no business has. */
const loginFailuresKey = (tenantId: string | null, email: string) => `login-fail:${tenantId ?? "none"}:${sha256(email)}`;

/** R330: the password of one login, already counted as a wrong guess at another business's. */
const countedPasswordKey = (tenantId: string, email: string, passwordHash: string) =>
  `login-counted:${tenantId}:${sha256(email)}:${sha256(passwordHash)}`;

/** R660 */
const accountDeleted = (requestedAt: Date) =>
  new ForbiddenException({ code: "account_deleted", message: "This account was deleted", ...serializeEraseAt(requestedAt) });

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly tenantContext: TenantContextService,
    private readonly tenantResolver: TenantResolverService,
    private readonly limits: RateLimitService,
    private readonly redis: RedisService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  /**
   * R710: an email and a password — the CMS is one shared domain, so the
   * business is found from the email. The password is tried against the login
   * of each business that has one for it: one fits, they're in; several fit,
   * the answer lists them and `tenantId` comes back with the choice. A list is
   * only ever given for a right password, so it reveals nothing to anyone else.
   */
  async login({ email, password, tenantId }: LoginRequest): Promise<IssuedSession | LoginBusinessChoice> {
    const normalizedEmail = normalizeLoginEmail(email);
    const found = await this.tenantResolver.resolveTenantIdsByLoginEmail(normalizedEmail);
    const candidates = tenantId == null ? found : found.filter((id) => id === tenantId);

    // R330: an account under attack stops accepting guesses for a while.
    // The attempt is counted *before* the password is checked — a check-then-
    // count would let a burst of simultaneous guesses all slip past the limit.
    // A correct password clears the count, so it only ever holds failures
    // (plus at most the attempts in flight).
    //
    // Counted per business, never once per email: anyone who runs a business
    // can create a login there with someone else's email and a password of
    // their own, and signing in to it would clear a shared count between guesses.
    // An email nobody has counts too, so it locks exactly like a real one.
    const open: string[] = [];
    let retryAfterSeconds = 0;
    for (const id of candidates.length > 0 ? candidates : [null]) {
      const attempt = await this.limits.hit(loginFailuresKey(id, normalizedEmail), LOGIN_FAILURES_MAX, LOGIN_FAILURES_WINDOW_SECONDS);
      if (!attempt.allowed) retryAfterSeconds = Math.max(retryAfterSeconds, attempt.retryAfterSeconds);
      else if (id) open.push(id);
    }

    const matches: LoginMatch[] = [];
    const missed: string[] = [];
    let compared = false;
    for (const id of open) {
      const login = await this.findLogin(id, normalizedEmail);
      if (!login) continue;
      compared = true;
      if (await bcrypt.compare(String(password ?? ""), login.user.passwordHash)) matches.push(login);
      else missed.push(id);
    }

    if (matches.length === 0) {
      // Some of this email's logins weren't tried at all: "wrong password" could be untrue.
      if (retryAfterSeconds > 0) throw tooManyRequests(retryAfterSeconds);
      if (!compared) await bcrypt.compare(String(password ?? ""), DUMMY_HASH);
      throw new UnauthorizedException(INVALID_LOGIN);
    }
    for (const match of matches) await this.limits.reset(loginFailuresKey(match.user.tenantId, normalizedEmail));
    for (const id of missed) await this.forgiveRepeat(id, normalizedEmail, matches);

    // R660: only someone who knows the password learns the account was deleted
    // — and a deleted one never stands in the way of a business that's still there.
    const live = matches.filter((match) => !match.tenant.deletionRequestedAt);
    const [first, ...others] = live;
    if (!first) throw accountDeleted(matches[0]?.tenant.deletionRequestedAt ?? new Date());
    if (others.length > 0) {
      return {
        businesses: live.map(({ user, tenant }) => ({ tenantId: user.tenantId, name: tenant.name, subdomain: tenant.subdomain })),
      };
    }

    await this.tenantContext.runWithTenant(first.user.tenantId, () =>
      this.prisma.forTenant((tx) => tx.tenantUser.update({ where: { id: first.user.id }, data: { lastLoginAt: new Date() } })),
    );
    return this.issue(first.user);
  }

  /**
   * R330: someone signing in at one business, over and over, isn't guessing at
   * their other one, whose password differs. So the password of a login that
   * fits counts against the others once, not each time. Once it must: the
   * login may be a stranger's, made for this email and given a new password
   * for every guess at the real one — and each new password is a new hash.
   */
  private async forgiveRepeat(tenantId: string, email: string, matches: LoginMatch[]): Promise<void> {
    let counted = false;
    for (const { user } of matches) {
      if (!(await this.limits.firstInWindow(countedPasswordKey(tenantId, email, user.passwordHash), LOGIN_FAILURES_WINDOW_SECONDS))) counted = true;
    }
    if (counted) await this.limits.takeBack(loginFailuresKey(tenantId, email));
  }

  /** R730: the owner of a business created a moment ago, once their email is confirmed. */
  async signInNewOwner(tenantId: string, userId: string): Promise<IssuedSession> {
    const owner = await this.tenantContext.runWithTenant(tenantId, () =>
      this.prisma.forTenant((tx) => tx.tenantUser.update({ where: { id: userId, tenantId }, data: { lastLoginAt: new Date() } })),
    );
    return this.issue(owner);
  }

  /**
   * Consumes an invite token (R50). tenantId travels with the token in the
   * request because `tenant_user` is RLS-protected and fails closed with no
   * tenant context. tenantId isn't the secret here; the token match is.
   * Issues a JWT on success so the professional lands in the CMS already
   * signed in, same claims shape as login().
   */
  async setPassword({ tenantId, token, password }: SetPasswordRequest): Promise<IssuedSession> {
    const valid = validatePassword(password);
    if (!UUID.test(String(tenantId))) throw new UnauthorizedException("Invalid or expired invite link");
    this.tenantContext.update({ tenantId });

    const user = await this.prisma.forTenant((tx) =>
      tx.tenantUser.findFirst({
        where: { tenantId, inviteTokenHash: sha256(String(token)), inviteTokenExpiresAt: { gt: new Date() } },
      }),
    );
    if (!user) {
      throw new UnauthorizedException("Invalid or expired invite link");
    }
    await this.assertAccountLive(tenantId);

    const updated = await this.prisma.forTenant(async (tx) =>
      tx.tenantUser.update({
        where: { id: user.id },
        data: {
          passwordHash: await bcrypt.hash(valid, 10),
          inviteTokenHash: null,
          inviteTokenExpiresAt: null,
          lastLoginAt: new Date(),
          // R320: a new password ends every older session
          sessionVersion: { increment: 1 },
        },
      }),
    );
    return this.issue(updated);
  }

  /**
   * R310: always resolves the same way — whether the account exists or a limit
   * was hit — so the answer can't be used to find accounts. R710: someone with
   * logins at several businesses gets one email for each, naming it: the
   * passwords are separate, so each link changes only its own.
   */
  async forgotPassword({ email, locale }: ForgotPasswordRequest): Promise<void> {
    const normalizedEmail = normalizeLoginEmail(email);
    for (const tenantId of await this.tenantResolver.resolveTenantIdsByLoginEmail(normalizedEmail)) {
      await this.tenantContext.runWithTenant(tenantId, () => this.sendResetLink(tenantId, normalizedEmail, locale));
    }
  }

  /** R310: one business's reset link, emailed. Runs inside that business's context. */
  private async sendResetLink(tenantId: string, email: string, locale: string | undefined): Promise<void> {
    const perAccount = await this.limits.hit(
      `reset-request:${tenantId}:${sha256(email)}`,
      RESET_REQUESTS_PER_ACCOUNT,
      RESET_REQUESTS_WINDOW_SECONDS,
    );
    if (!perAccount.allowed) return;

    const found = await this.findLogin(tenantId, email);
    // R660: a deleted account sends no reset link (and the answer stays the same).
    if (!found || found.tenant.deletionRequestedAt) return;
    const { user, tenant } = found;

    const token = randomBytes(32).toString("base64url");
    await this.prisma.forTenant((tx) =>
      tx.tenantUser.update({
        where: { id: user.id },
        data: {
          passwordResetTokenHash: sha256(token),
          passwordResetExpiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
        },
      }),
    );

    // Never on the response: the request is unauthenticated, so that would let
    // anyone reset anyone's password. By email only.
    const resetUrl = `${cmsBaseUrl(this.config.get<string>("CMS_URL"))}/reset-password/${tenantId}/${token}`;
    await this.mail.send({
      to: user.email,
      kind: "password_reset",
      // The business's name goes in the email, so the user knows which login it's for.
      content: passwordResetEmail({ lang: toMailLang(locale), salonName: tenant.name, email: user.email, resetUrl }),
    });
  }

  /** R310: single use; ends every session of the user (R320) and signs them in. */
  async resetPassword({ tenantId, token, password }: ResetPasswordRequest): Promise<IssuedSession> {
    const valid = validatePassword(password);
    if (!UUID.test(String(tenantId))) throw new UnauthorizedException("Invalid or expired reset link");
    this.tenantContext.update({ tenantId });

    const user = await this.prisma.forTenant((tx) =>
      tx.tenantUser.findFirst({
        where: {
          tenantId,
          isActive: true,
          passwordResetTokenHash: sha256(String(token)),
          passwordResetExpiresAt: { gt: new Date() },
        },
      }),
    );
    if (!user) {
      throw new UnauthorizedException("Invalid or expired reset link");
    }
    await this.assertAccountLive(tenantId);

    const updated = await this.prisma.forTenant(async (tx) =>
      tx.tenantUser.update({
        where: { id: user.id },
        data: {
          passwordHash: await bcrypt.hash(valid, 10),
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
          lastLoginAt: new Date(),
          sessionVersion: { increment: 1 },
        },
      }),
    );
    await this.limits.reset(loginFailuresKey(tenantId, updated.email));
    return this.issue(updated);
  }

  /**
   * R320: ends this session — its id is refused until the token would have
   * expired anyway. If Redis can't take that note, every session of the user
   * ends instead: logging out must never quietly do nothing.
   */
  /**
   * R320: logging out must work even when the session is already dead (a
   * reset elsewhere, a deactivation) — the caller drops the cookie regardless.
   * A token that still verifies is also revoked; one that doesn't has nothing
   * left to revoke.
   */
  async logoutToken(token: string | undefined): Promise<void> {
    if (!token) return;
    let claims: JwtClaims;
    try {
      claims = await this.jwt.verifyAsync<JwtClaims>(token);
    } catch {
      return;
    }
    if (claims.jti) await this.logout(claims);
  }

  async logout(claims: JwtClaims): Promise<boolean> {
    const ttl = claims.exp - Math.floor(Date.now() / 1000);
    if (ttl <= 0) return true;
    try {
      await this.redis.client.set(revokedSessionKey(claims.jti), "1", "EX", ttl);
    } catch (error) {
      this.logger.warn(`logout fell back to ending every session: ${String(error)}`);
      this.tenantContext.update({ tenantId: claims.tenantId });
      await this.prisma.forTenant((tx) =>
        tx.tenantUser.update({ where: { id: claims.sub }, data: { sessionVersion: { increment: 1 } } }),
      );
    }
    return true;
  }

  /**
   * R660: a deleted account lets no one in — the answer says so, with the day
   * it will be erased, so the owner knows to ask for it back in time.
   */
  private async assertAccountLive(tenantId: string): Promise<void> {
    const tenant = await this.prisma.forTenant((tx) =>
      tx.tenant.findUnique({ where: { id: tenantId }, select: { deletionRequestedAt: true } }),
    );
    if (tenant?.deletionRequestedAt) throw accountDeleted(tenant.deletionRequestedAt);
  }

  /** This email's active login at one business, read inside that business's own context. */
  private findLogin(tenantId: string, email: string): Promise<LoginMatch | null> {
    return this.tenantContext.runWithTenant(tenantId, () =>
      this.prisma.forTenant(async (tx) => {
        const user = await tx.tenantUser.findFirst({ where: { tenantId, email, isActive: true } });
        const tenant = user
          ? await tx.tenant.findUnique({ where: { id: tenantId }, select: { name: true, subdomain: true, deletionRequestedAt: true } })
          : null;
        return user && tenant ? { user, tenant } : null;
      }),
    );
  }

  /**
   * A signed session. The token goes into the httpOnly cookie (the controller
   * sets it) and nowhere else; the CMS gets only `session`.
   */
  private async issue(user: SessionUser): Promise<IssuedSession> {
    const claims: Omit<JwtClaims, "iat" | "exp" | "jti"> = {
      sub: user.id,
      tenantId: user.tenantId,
      role: user.role,
      sv: user.sessionVersion,
      // R320: the 90-day limit counts from here; renewals carry it over
      authTime: Math.floor(Date.now() / 1000),
      ...(user.professionalId ? { professionalId: user.professionalId } : {}),
    };
    const token = await this.jwt.signAsync(claims, { jwtid: randomUUID() });
    const { exp } = this.jwt.decode<{ exp: number }>(token);
    return { token, session: toSession({ ...claims, exp }) };
  }
}

export interface IssuedSession {
  token: string;
  session: CmsSession;
}

/** R320: the session as the CMS sees it — derived from the claims, minus the token. */
export function toSession(claims: Pick<JwtClaims, "sub" | "tenantId" | "role" | "professionalId" | "exp">): CmsSession {
  return {
    userId: claims.sub,
    tenantId: claims.tenantId,
    role: claims.role,
    professionalId: claims.professionalId ?? null,
    expiresAt: new Date(claims.exp * 1000).toISOString(),
  };
}

export const revokedSessionKey = (jti: string) => `revoked-session:${jti}`;
