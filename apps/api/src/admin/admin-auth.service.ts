import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { HttpException, HttpStatus, Injectable, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcryptjs";
import * as QRCode from "qrcode";
import type { AdminLoginRequest, AdminLoginResponse, AdminMfaResponse, AdminMfaStatus, AdminSession } from "@booking/shared-types";
import { RedisService } from "../redis/redis.service.js";
import { RateLimitService } from "../rate-limit/rate-limit.service.js";
import { AdminMfaService } from "./admin-mfa.service.js";
import { matchTotp, newTotpSecret, otpauthUrl } from "./totp.js";

/** How long an admin stays signed in. */
export const ADMIN_SESSION_SECONDS = 2 * 60 * 60;

/** Sign-in attempts from every address together, per hour — on top of the per-address limit. */
export const ADMIN_LOGIN_GLOBAL_MAX = 30;

/** R670: how long the second step may take after the password, and how many wrong codes it allows. */
export const ADMIN_MFA_CHALLENGE_SECONDS = 10 * 60;
export const ADMIN_MFA_MAX_ATTEMPTS = 5;

/** The name the authenticator app shows beside the codes. */
const MFA_ISSUER = "Book-it admin";

const sessionKey = (id: string) => `admin-session:${id}`;
const challengeKey = (id: string) => `admin-mfa-challenge:${id}`;
const TOKEN_TYPE = "platform-admin";
const CHALLENGE_TYPE = "platform-admin-mfa";

/** Compared when the email is wrong, so a wrong email takes as long as a wrong password. */
const DECOY_HASH = bcrypt.hashSync(randomBytes(16).toString("hex"), 10);

const digest = (value: string) => createHash("sha256").update(value.trim().toLowerCase()).digest();

interface AdminClaims {
  typ: string;
  email: string;
  /** R670: the session passed the second step. Sessions from before R670 have none and are refused. */
  mfa?: boolean;
  jti?: string;
}

/** R670: the second step in progress, held in Redis between the password and the code. */
interface Challenge {
  stage: "verify" | "enroll";
  /** enroll only: the secret the QR code holds, kept until a code proves the app has it. */
  secret?: string;
  attempts: number;
}

export interface IssuedAdminSession {
  token: string;
  session: AdminSession;
}

/**
 * R430: the one platform admin, configured in the environment — not a CMS
 * user and tied to no salon. Its tokens are signed with a key derived from
 * JWT_SECRET but different from the CMS's, and carry their own type, so a CMS
 * session can never pass as an admin one or the other way round. Each session
 * is also held in Redis, so signing out ends it.
 *
 * R670: a right password alone signs no one in. It opens a short-lived
 * challenge (its own token type, in its own cookie), and only a code from the
 * admin's authenticator app — or a one-time recovery code — turns it into a
 * session. Until 2FA is set up, the challenge is its setup.
 */
@Injectable()
export class AdminAuthService {
  private readonly email: string | undefined;
  private readonly passwordHash: string | undefined;
  private readonly jwt: JwtService;

  constructor(
    config: ConfigService,
    private readonly redis: RedisService,
    private readonly limits: RateLimitService,
    private readonly mfa: AdminMfaService,
  ) {
    this.email = config.get<string>("ADMIN_EMAIL")?.trim() || undefined;
    this.passwordHash = config.get<string>("ADMIN_PASSWORD_HASH")?.trim() || undefined;
    const secret = createHmac("sha256", config.getOrThrow<string>("JWT_SECRET")).update(TOKEN_TYPE).digest("hex");
    this.jwt = new JwtService({ secret, signOptions: { expiresIn: ADMIN_SESSION_SECONDS } });
  }

  /** Configured at all. Without both settings the admin page doesn't exist. */
  get enabled(): boolean {
    return this.email !== undefined && this.passwordHash !== undefined;
  }

  assertEnabled(): void {
    if (!this.enabled) throw new NotFoundException();
  }

  /** Step one: the password. Answers with what step two is, and the challenge token for its cookie. */
  async login(body: AdminLoginRequest): Promise<{ challengeToken: string; expiresAt: Date; next: AdminLoginResponse }> {
    this.assertEnabled();
    await this.limitGlobally("admin-login:all");

    const email = typeof body?.email === "string" ? body.email : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const emailMatches = timingSafeEqual(digest(email), digest(this.email ?? ""));
    // Always one bcrypt comparison, so the response time doesn't tell whether the email was right.
    const passwordMatches = await bcrypt.compare(password, emailMatches ? (this.passwordHash ?? DECOY_HASH) : DECOY_HASH);
    if (!emailMatches || !passwordMatches) {
      throw new UnauthorizedException("Wrong email or password");
    }

    const adminEmail = this.email ?? "";
    const enrolled = (await this.mfa.status(adminEmail)) !== null;
    const challenge: Challenge = enrolled ? { stage: "verify", attempts: 0 } : { stage: "enroll", secret: newTotpSecret(), attempts: 0 };
    const id = randomUUID();
    await this.redis.client.set(challengeKey(id), JSON.stringify(challenge), "EX", ADMIN_MFA_CHALLENGE_SECONDS);
    const challengeToken = await this.jwt.signAsync({ typ: CHALLENGE_TYPE, email: adminEmail }, { jwtid: id, expiresIn: ADMIN_MFA_CHALLENGE_SECONDS });
    const expiresAt = new Date(Date.now() + ADMIN_MFA_CHALLENGE_SECONDS * 1000);

    if (!challenge.secret) return { challengeToken, expiresAt, next: { mfa: "verify" } };
    const url = otpauthUrl(challenge.secret, MFA_ISSUER, adminEmail);
    const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
    return {
      challengeToken,
      expiresAt,
      next: { mfa: "enroll", secret: challenge.secret, otpauthUrl: url, qrCode: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}` },
    };
  }

  /**
   * Step two: a code for the challenge the password opened. Setting up, the
   * code proves the app holds the secret, and the recovery codes come back
   * once. Five wrong codes end the challenge: back to the password.
   */
  async completeMfa(
    challengeToken: string | undefined,
    code: unknown,
    nowMs = Date.now(),
  ): Promise<IssuedAdminSession & { result: Omit<AdminMfaResponse, "session"> }> {
    this.assertEnabled();
    await this.limitGlobally("admin-mfa:all");

    const id = await this.challengeId(challengeToken);
    const stored = id ? await this.redis.client.get(challengeKey(id)) : null;
    const challenge = stored ? parseChallenge(stored) : null;
    if (!id || !challenge) throw new UnauthorizedException("Sign in again");

    challenge.attempts += 1;
    if (challenge.attempts > ADMIN_MFA_MAX_ATTEMPTS) {
      await this.redis.client.del(challengeKey(id));
      throw new UnauthorizedException("Too many wrong codes. Sign in again.");
    }
    await this.redis.client.set(challengeKey(id), JSON.stringify(challenge), "KEEPTTL");

    const adminEmail = this.email ?? "";
    let result: Omit<AdminMfaResponse, "session">;
    if (challenge.stage === "enroll" && challenge.secret) {
      const step = matchTotp(challenge.secret, code, nowMs);
      if (step === null) throw new UnauthorizedException("Wrong code");
      const recoveryCodes = await this.mfa.enroll(adminEmail, challenge.secret, step);
      if (!recoveryCodes) {
        await this.redis.client.del(challengeKey(id));
        throw new UnauthorizedException("Two-step sign-in was just set up from another sign-in. Sign in again.");
      }
      result = { recoveryCodes, recoveryCodesLeft: recoveryCodes.length, usedRecoveryCode: false };
    } else {
      const check = await this.mfa.check(adminEmail, code, nowMs);
      if (!check) throw new UnauthorizedException("Wrong code");
      const status = await this.mfa.status(adminEmail);
      result = { recoveryCodesLeft: status?.recoveryCodesLeft ?? 0, usedRecoveryCode: check.kind === "recovery" };
    }

    // A challenge opens one session.
    await this.redis.client.del(challengeKey(id));
    return { ...(await this.issueSession()), result };
  }

  /** R670: two-step sign-in as it stands, for the admin page's security section. */
  async mfaStatus(): Promise<AdminMfaStatus | null> {
    const status = await this.mfa.status(this.email ?? "");
    return status ? { enrolledAt: status.enrolledAt.toISOString(), recoveryCodesLeft: status.recoveryCodesLeft } : null;
  }

  /** R670: new recovery codes, for a signed-in admin who also types a current code from the app (not a recovery code). */
  async regenerateRecoveryCodes(code: unknown, nowMs = Date.now()): Promise<string[]> {
    await this.limitGlobally("admin-mfa:all");
    const check = await this.mfa.check(this.email ?? "", code, nowMs);
    if (!check || check.kind !== "totp") throw new UnauthorizedException("Wrong code: use a code from the authenticator app");
    return this.mfa.regenerateRecoveryCodes(this.email ?? "");
  }

  /** The session a token stands for, or null — expired, signed out, forged, a challenge, or a CMS token. */
  async verify(token: string | undefined): Promise<AdminSession | null> {
    if (!this.enabled || !token) return null;
    let claims: AdminClaims & { exp?: number };
    try {
      claims = await this.jwt.verifyAsync<AdminClaims & { exp?: number }>(token);
    } catch {
      return null;
    }
    if (claims.typ !== TOKEN_TYPE || claims.mfa !== true || !claims.jti || claims.email !== this.email) return null;
    if ((await this.redis.client.exists(sessionKey(claims.jti))) !== 1) return null;
    return { email: claims.email, expiresAt: new Date((claims.exp ?? 0) * 1000).toISOString() };
  }

  /** Ends the session for good. A token that isn't valid has nothing to end. */
  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    try {
      const claims = await this.jwt.verifyAsync<AdminClaims>(token);
      if (claims.jti) await this.redis.client.del(sessionKey(claims.jti));
    } catch {
      // Expired or forged: already no session.
    }
  }

  private async issueSession(): Promise<IssuedAdminSession> {
    const id = randomUUID();
    const token = await this.jwt.signAsync({ typ: TOKEN_TYPE, email: this.email, mfa: true }, { jwtid: id });
    await this.redis.client.set(sessionKey(id), "1", "EX", ADMIN_SESSION_SECONDS);
    const expiresAt = new Date(Date.now() + ADMIN_SESSION_SECONDS * 1000);
    return { token, session: { email: this.email ?? "", expiresAt: expiresAt.toISOString() } };
  }

  /** The challenge a token stands for, or null — expired, forged, a session token, or for another admin email. */
  private async challengeId(token: string | undefined): Promise<string | null> {
    if (!token) return null;
    try {
      const claims = await this.jwt.verifyAsync<AdminClaims>(token);
      return claims.typ === CHALLENGE_TYPE && claims.email === this.email && claims.jti ? claims.jti : null;
    } catch {
      return null;
    }
  }

  private async limitGlobally(key: string): Promise<void> {
    const global = await this.limits.hit(key, ADMIN_LOGIN_GLOBAL_MAX, 60 * 60);
    if (!global.allowed) {
      throw new HttpException({ code: "rate_limited", retryAfterSeconds: global.retryAfterSeconds }, HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}

function parseChallenge(stored: string): Challenge | null {
  try {
    const value = JSON.parse(stored) as Partial<Challenge>;
    if ((value.stage !== "verify" && value.stage !== "enroll") || typeof value.attempts !== "number") return null;
    return { stage: value.stage, attempts: value.attempts, ...(typeof value.secret === "string" ? { secret: value.secret } : {}) };
  } catch {
    return null;
  }
}
