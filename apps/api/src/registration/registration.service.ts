import { createHash } from "node:crypto";
import { BadRequestException, ConflictException, Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcryptjs";
import type {
  ConfirmRegistrationRequest,
  RegistrationAddress,
  RegistrationCodeErrorResponse,
  ResendRegistrationCodeRequest,
  StartRegistrationRequest,
  StartRegistrationResponse,
} from "@booking/shared-types";
import { suggestSubdomain } from "../admin/subdomain-suggestion.js";
import { AuthService, type IssuedSession } from "../auth/auth.service.js";
import { OnboardingService, subdomainProblem } from "../internal/onboarding.service.js";
import { MailService } from "../notifications/mail.service.js";
import { newBusinessEmail, registrationCodeEmail, toMailLang } from "../notifications/mail-templates.js";
import { adminPageUrl, notifyAddresses } from "../notifications/staff-addresses.js";
import { tooManyRequests } from "../rate-limit/rate-limit.guard.js";
import { RateLimitService } from "../rate-limit/rate-limit.service.js";
import { PendingRegistrationStore, type IssuedCode } from "./pending-registration.store.js";
import { addressCandidates, registrationError, validateRegistration } from "./registration-rules.js";

/** The product is for Georgia; the owner can't pick a zone in the form, so it isn't asked. */
const TIMEZONE = "Asia/Tbilisi";

/** R330: codes one address can be sent in an hour, however many registrations ask for them. */
const CODES_PER_EMAIL = 5;
const CODES_WINDOW_SECONDS = 60 * 60;

const codeError = (reason: RegistrationCodeErrorResponse["reason"]) =>
  new BadRequestException({ code: "registration_code", reason, message: `The code is ${reason}` } satisfies RegistrationCodeErrorResponse);

/**
 * R730: a business owner registers their own business. The form is checked and
 * waits for the code emailed to them; only entering it creates the business —
 * through the same OnboardingService as the platform admin's — and signs its
 * owner in. An email that already has a login elsewhere is fine (R710), so
 * nothing here ever says whether it has one.
 */
@Injectable()
export class RegistrationService {
  private readonly logger = new Logger(RegistrationService.name);

  constructor(
    private readonly pending: PendingRegistrationStore,
    private readonly onboarding: OnboardingService,
    private readonly auth: AuthService,
    private readonly mail: MailService,
    private readonly limits: RateLimitService,
    private readonly config: ConfigService,
  ) {}

  /** A free address made from the business's name; "" when nothing in the name can be used. */
  async suggestAddress(name: string): Promise<RegistrationAddress> {
    const candidates = addressCandidates(suggestSubdomain(String(name).slice(0, 200))).filter((address) => !subdomainProblem(address));
    const taken = await this.onboarding.takenSubdomains(candidates);
    const free = candidates.find((address) => !taken.has(address));
    return free ? { address: free, state: "available" } : { address: "", state: "invalid" };
  }

  /** Whether an address the owner typed can be theirs. Booking sites are public, so this gives nothing away. */
  async checkAddress(typed: string): Promise<RegistrationAddress> {
    const address = String(typed).trim().toLowerCase();
    const problem = subdomainProblem(address);
    if (problem) return { address, state: problem };
    return { address, state: (await this.onboarding.takenSubdomains([address])).has(address) ? "taken" : "available" };
  }

  async start(request: StartRegistrationRequest): Promise<StartRegistrationResponse> {
    const { password, ...input } = validateRegistration(request);
    if ((await this.onboarding.takenSubdomains([input.subdomain])).size > 0) throw registrationError("subdomain", "taken");
    await this.assertMayEmail(input.email);

    const issued = await this.pending.create({ ...input, passwordHash: await bcrypt.hash(password, 10) });
    return this.sendCode(input.email, issued, request.locale);
  }

  async resend({ registrationId, locale }: ResendRegistrationCodeRequest): Promise<StartRegistrationResponse> {
    const id = String(registrationId ?? "");
    const pending = await this.pending.find(id);
    if (!pending) throw codeError("expired");
    const wait = await this.pending.claimResend(id);
    if (wait > 0) throw tooManyRequests(wait);
    await this.assertMayEmail(pending.email);
    return this.sendCode(pending.email, await this.pending.renew(id, pending), locale);
  }

  /** The right code creates the business, once, and signs its owner in. */
  async confirm({ registrationId, code }: ConfirmRegistrationRequest): Promise<IssuedSession> {
    const id = String(registrationId ?? "");
    const pending = await this.pending.checkCode(id, String(code ?? "").replace(/\s/g, ""));
    if (pending === "wrong" || pending === "expired") throw codeError(pending);
    if (!(await this.pending.claim(id))) throw codeError("expired");

    const { businessName, subdomain, email, passwordHash, phone, termsVersion } = pending;
    const created = await this.onboarding
      .createTenant({ name: businessName, timezone: TIMEZONE, subdomain, ownerEmail: email, passwordHash, selfRegistration: { phone, termsVersion } })
      .catch(async (error: unknown) => {
        // Someone took the address while the code was on its way.
        if (error instanceof ConflictException) {
          await this.pending.finish(id);
          throw registrationError("subdomain", "taken");
        }
        // Nothing was created: the same code works again.
        await this.pending.release(id);
        throw error;
      });
    await this.pending.finish(id);
    this.logger.log(`business ${created.tenantId} registered itself`);
    // Never awaited, so it must never throw either.
    this.tellStaff({ name: businessName, subdomain, email, phone }).catch((error: unknown) =>
      this.logger.error(`staff weren't told about ${created.tenantId}: ${(error as Error).message}`),
    );
    return this.auth.signInNewOwner(created.tenantId, created.ownerUserId);
  }

  private async assertMayEmail(email: string): Promise<void> {
    const key = `registration-codes:${createHash("sha256").update(email).digest("hex")}`;
    const { allowed, retryAfterSeconds } = await this.limits.hit(key, CODES_PER_EMAIL, CODES_WINDOW_SECONDS);
    if (!allowed) throw tooManyRequests(retryAfterSeconds);
  }

  /**
   * The code only ever travels by email. Without a provider, development gets
   * it on the answer (as phone codes do); production never does — that would
   * let anyone register with an address that isn't theirs.
   */
  private async sendCode(email: string, { registrationId, code, expiresAt }: IssuedCode, locale: string | undefined): Promise<StartRegistrationResponse> {
    const emailed = await this.mail.send({ to: email, kind: "registration_code", content: registrationCodeEmail({ lang: toMailLang(locale), code }) });
    const devOnly = !this.mail.configured && this.config.get<string>("NODE_ENV") !== "production";
    if (!emailed && !devOnly) {
      throw new ServiceUnavailableException({ code: "registration_mail", message: "We couldn't email the code" });
    }
    return { registrationId, expiresAt: expiresAt.toISOString(), devCode: devOnly ? code : null };
  }

  private async tellStaff(business: { name: string; subdomain: string; email: string; phone: string | null }): Promise<void> {
    const to = notifyAddresses(this.config.get<string>("CONTACT_NOTIFY_EMAIL"));
    if (to.length === 0) return;
    await this.mail.send({
      to,
      kind: "new_business",
      content: newBusinessEmail({ ...business, adminUrl: adminPageUrl(this.config.get<string>("API_PUBLIC_URL")) }),
    });
  }
}
