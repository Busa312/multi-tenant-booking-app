import { BadRequestException, ConflictException, type HttpException } from "@nestjs/common";
import type { RegistrationErrorResponse, RegistrationField, RegistrationProblem, StartRegistrationRequest } from "@booking/shared-types";
import { MAX_PASSWORD_BYTES, MIN_PASSWORD_LENGTH } from "../booking/booking-rules.js";
import { normalizeLoginEmail } from "../common/login-email.js";
import { CONTACT_PHONE, TERMS_VERSION } from "../contact/contact-form.js";
import { EMAIL, MAX_BUSINESS_NAME, subdomainProblem } from "../internal/onboarding.service.js";

/** What a registration keeps until its code is entered. The password is hashed before it is stored anywhere. */
export interface ValidRegistration {
  businessName: string;
  subdomain: string;
  email: string;
  password: string;
  phone: string | null;
  termsVersion: string;
}

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** R730: the form's field at fault and why, as codes the CMS words in its own language. */
export function registrationError(field: RegistrationField, reason: RegistrationProblem): HttpException {
  const body: RegistrationErrorResponse = { code: "registration_field", field, reason, message: `${field}: ${reason}` };
  return reason === "taken" ? new ConflictException(body) : new BadRequestException(body);
}

/** R730: the form, cleaned up and checked; throws naming the first field at fault, in the form's order. */
export function validateRegistration(input: StartRegistrationRequest): ValidRegistration {
  const businessName = text(input?.businessName);
  if (!businessName) throw registrationError("businessName", "missing");
  if (businessName.length > MAX_BUSINESS_NAME) throw registrationError("businessName", "too_long");

  const subdomain = text(input?.subdomain).toLowerCase();
  const problem = subdomainProblem(subdomain);
  if (problem) throw registrationError("subdomain", problem);

  const email = normalizeLoginEmail(input?.email);
  if (!EMAIL.test(email) || email.length > 200) throw registrationError("email", "invalid");

  // R310's rule
  const password = typeof input?.password === "string" ? input.password : "";
  if (password.length < MIN_PASSWORD_LENGTH) throw registrationError("password", "too_short");
  if (Buffer.byteLength(password) > MAX_PASSWORD_BYTES) throw registrationError("password", "too_long");

  const phone = text(input?.phone);
  if (phone && !CONTACT_PHONE.test(phone)) throw registrationError("phone", "invalid");

  // R690: which version they accepted is recorded, so without one there's no acceptance.
  const termsVersion = text(input?.acceptedTermsVersion);
  if (!TERMS_VERSION.test(termsVersion)) throw registrationError("terms", "missing");

  return { businessName, subdomain, email, password, phone: phone || null, termsVersion };
}

/** The suggested address, then numbered ones, for a name whose own is taken or reserved. */
export function addressCandidates(base: string): string[] {
  if (!base) return [];
  const stem = base.slice(0, 60).replace(/-+$/, "");
  return [base, ...Array.from({ length: 30 }, (_, index) => `${stem}-${index + 2}`)];
}
