import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "../../generated/prisma/index.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { matchTotp } from "./totp.js";

/** R670: how many recovery codes a set holds. */
export const RECOVERY_CODE_COUNT = 10;

// No 0/o, 1/l/i: a code copied onto paper must read back the same.
const RECOVERY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** The row's key: the admin email, normalized and hashed (R430's ADMIN_EMAIL). */
export const adminEmailHash = (email: string) => sha256(email.trim().toLowerCase());

/** What a person typed as a recovery code, without spaces, hyphens or case. */
export const normalizeRecoveryCode = (input: unknown) =>
  typeof input === "string" ? input.toLowerCase().replace(/[\s-]/g, "") : "";

/** A fresh set: ten codes of ten characters (about 50 bits each), shown as "abcde-fghjk". */
export function newRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const chars = Array.from({ length: 10 }, () => RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)]).join("");
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
  });
}

/** Recovery codes are random and long, so a plain hash is enough (no bcrypt needed). */
export const hashRecoveryCode = (code: string) => sha256(normalizeRecoveryCode(code));

export interface AdminMfaStatus {
  enrolledAt: Date;
  recoveryCodesLeft: number;
}

export type MfaCheck = { kind: "totp" } | { kind: "recovery"; left: number };

/**
 * R670: the platform admin's second factor, kept in `admin_mfa`. The
 * authenticator secret is encrypted (AES-256-GCM, key derived from JWT_SECRET,
 * so a copy of the database alone can't make codes); recovery codes are kept
 * only as hashes. Every acceptance is a conditional update, so two requests
 * racing with the same code can't both get in.
 */
@Injectable()
export class AdminMfaService {
  private readonly logger = new Logger(AdminMfaService.name);
  private readonly key: Buffer;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.key = createHmac("sha256", config.getOrThrow<string>("JWT_SECRET")).update("admin-mfa-secret").digest();
  }

  async status(email: string): Promise<AdminMfaStatus | null> {
    const row = await this.prisma.client.adminMfa.findUnique({ where: { emailHash: adminEmailHash(email) } });
    return row ? { enrolledAt: row.enrolledAt, recoveryCodesLeft: row.recoveryCodeHashes.length } : null;
  }

  /**
   * Turns 2FA on with a secret the admin has just proved (`step`: the code's
   * step, so it can't be used again). Returns the recovery codes, to be shown
   * once — or null when 2FA was turned on meanwhile by another sign-in.
   */
  async enroll(email: string, secret: string, step: number): Promise<string[] | null> {
    const codes = newRecoveryCodes();
    try {
      await this.prisma.client.adminMfa.create({
        data: {
          emailHash: adminEmailHash(email),
          secretEncrypted: this.encrypt(secret),
          recoveryCodeHashes: codes.map(hashRecoveryCode),
          lastUsedStep: BigInt(step),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return null;
      throw error;
    }
    this.logger.log("two-step sign-in turned on for the platform admin");
    return codes;
  }

  /** A code from the app, or a recovery code (used up by this). Null: neither. */
  async check(email: string, input: unknown, nowMs = Date.now()): Promise<MfaCheck | null> {
    const emailHash = adminEmailHash(email);
    const row = await this.prisma.client.adminMfa.findUnique({ where: { emailHash } });
    if (!row) return null;

    const step = matchTotp(this.decrypt(row.secretEncrypted), input, nowMs, Number(row.lastUsedStep));
    if (step !== null) {
      // Only if no later code was accepted meanwhile: a code works once.
      const { count } = await this.prisma.client.adminMfa.updateMany({
        where: { emailHash, lastUsedStep: { lt: BigInt(step) } },
        data: { lastUsedStep: BigInt(step) },
      });
      return count === 1 ? { kind: "totp" } : null;
    }

    const hash = hashRecoveryCode(String(input ?? ""));
    if (normalizeRecoveryCode(input).length !== 10 || !row.recoveryCodeHashes.includes(hash)) return null;
    const left = row.recoveryCodeHashes.filter((candidate) => candidate !== hash);
    // Only while the code is still there: two requests with it, one gets in.
    const { count } = await this.prisma.client.adminMfa.updateMany({
      where: { emailHash, recoveryCodeHashes: { has: hash } },
      data: { recoveryCodeHashes: left },
    });
    if (count !== 1) return null;
    this.logger.warn(`the platform admin signed in with a recovery code; ${left.length} left`);
    return { kind: "recovery", left: left.length };
  }

  /** A new set of recovery codes; the old ones stop working. */
  async regenerateRecoveryCodes(email: string): Promise<string[]> {
    const codes = newRecoveryCodes();
    await this.prisma.client.adminMfa.update({
      where: { emailHash: adminEmailHash(email) },
      data: { recoveryCodeHashes: codes.map(hashRecoveryCode) },
    });
    this.logger.log("new recovery codes made for the platform admin");
    return codes;
  }

  private encrypt(secret: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const data = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
    return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(":");
  }

  private decrypt(stored: string): string {
    const [version, iv, tag, data] = stored.split(":");
    if (version !== "v1" || !iv || !tag || !data) throw new Error("Unreadable admin 2FA secret");
    try {
      const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(iv, "base64"));
      decipher.setAuthTag(Buffer.from(tag, "base64"));
      return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
    } catch {
      // JWT_SECRET changed since 2FA was set up: reset it (DELETE FROM admin_mfa) and set it up again.
      this.logger.error("the admin 2FA secret can't be decrypted — was JWT_SECRET changed? Reset 2FA: DELETE FROM admin_mfa;");
      throw new Error("Unreadable admin 2FA secret");
    }
  }
}
