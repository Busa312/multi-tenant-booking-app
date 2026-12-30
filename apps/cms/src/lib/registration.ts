import { ApiError } from "@booking/api-client";
import type { RegistrationCodeErrorResponse, RegistrationErrorResponse, RegistrationField } from "@booking/shared-types";
import type { Messages } from "../i18n/I18nContext.js";

/** R730: what the owner fills in, apart from the address (useRegistrationAddress). */
export interface RegistrationDraft {
  businessName: string;
  email: string;
  password: string;
  phone: string;
  accepted: boolean;
}

/** One field's problem, as a message key. */
export interface FieldProblem {
  field: RegistrationField;
  message: string;
}

export type RegistrationFailure =
  | { kind: "field"; problem: FieldProblem }
  /** The emailed code: "wrong" can be tried again, "expired" needs a new one. */
  | { kind: "code"; reason: RegistrationCodeErrorResponse["reason"] }
  /** Anything else, as a message key. */
  | { kind: "other"; message: string };

export function problemKey(field: RegistrationField, reason: string, messages: Messages): string {
  const key = `${field}_${reason}`;
  return key in messages.register.problems ? `register.problems.${key}` : "common.somethingWrong";
}

/** The API's refusal, sorted by where the page shows it. */
export function registrationFailure(error: unknown, messages: Messages): RegistrationFailure {
  if (!(error instanceof ApiError)) return { kind: "other", message: "common.somethingWrong" };
  if (error.status === 429) return { kind: "other", message: "forgotPassword.errTooMany" };
  const body = error.body as Partial<RegistrationErrorResponse | RegistrationCodeErrorResponse> | { code?: string } | undefined;
  if (body?.code === "registration_field") {
    const { field, reason } = body as RegistrationErrorResponse;
    return { kind: "field", problem: { field, message: problemKey(field, reason, messages) } };
  }
  if (body?.code === "registration_code") return { kind: "code", reason: (body as RegistrationCodeErrorResponse).reason };
  if (body?.code === "registration_mail") return { kind: "other", message: "register.errMail" };
  return { kind: "other", message: "common.somethingWrong" };
}
