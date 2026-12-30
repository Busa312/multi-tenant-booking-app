import { useState } from "react";
import { MIN_PASSWORD_LENGTH } from "@booking/shared-types";
import { useI18n } from "../i18n/I18nContext.js";
import { siteAddressSuffix } from "../lib/publicSiteUrl.js";
import type { FieldProblem, RegistrationDraft } from "../lib/registration.js";
import type { RegistrationAddressField } from "../lib/useRegistrationAddress.js";
import { LegalConsent } from "./LegalConsent.js";
import { Button, Field, InputGroup, TextInput } from "./ui/index.js";

interface RegisterFormProps {
  draft: RegistrationDraft;
  onChange: (change: Partial<RegistrationDraft>) => void;
  address: RegistrationAddressField;
  problem: FieldProblem | null;
  submitting: boolean;
}

/** R730: everything asked of a new business — one form, the rest waits for the setup guide. */
export function RegisterForm({ draft, onChange, address, problem, submitting }: RegisterFormProps) {
  const { t } = useI18n();
  const [showPassword, setShowPassword] = useState(false);
  const errorOf = (field: FieldProblem["field"]) =>
    problem?.field === field ? t(problem.message, { min: MIN_PASSWORD_LENGTH }) : undefined;
  const addressError =
    errorOf("subdomain") ??
    (address.state && address.state !== "available" ? t(`register.problems.subdomain_${address.state}`) : undefined);

  return (
    <>
      <Field label={t("register.businessName")} htmlFor="business-name" error={errorOf("businessName")}>
        <TextInput
          id="business-name"
          value={draft.businessName}
          onChange={(e) => onChange({ businessName: e.target.value })}
          autoComplete="organization"
          maxLength={120}
          required
        />
      </Field>
      <Field
        label={t("register.address")}
        htmlFor="address"
        hint={addressError ? undefined : t(address.state === "available" ? "register.addressFree" : "register.addressHint")}
        error={addressError}
      >
        <InputGroup
          id="address"
          value={address.address}
          onChange={(e) => address.edit(e.target.value)}
          suffix={siteAddressSuffix()}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          maxLength={63}
          required
        />
      </Field>
      <Field label={t("login.emailLabel")} htmlFor="email" hint={t("register.emailHint")} error={errorOf("email")}>
        <TextInput
          id="email"
          type="email"
          value={draft.email}
          onChange={(e) => onChange({ email: e.target.value })}
          autoComplete="username"
          required
        />
      </Field>
      <Field
        label={t("login.passwordLabel")}
        htmlFor="password"
        hint={errorOf("password") ? undefined : t("register.passwordHint", { min: MIN_PASSWORD_LENGTH })}
        error={errorOf("password")}
      >
        {/* Shown on request instead of typed twice */}
        <InputGroup
          id="password"
          type={showPassword ? "text" : "password"}
          value={draft.password}
          onChange={(e) => onChange({ password: e.target.value })}
          autoComplete="new-password"
          action={{ label: t(showPassword ? "register.hide" : "register.show"), onClick: () => setShowPassword(!showPassword) }}
          required
        />
      </Field>
      <Field label={t("register.phone")} htmlFor="phone" hint={t("register.phoneHint")} error={errorOf("phone")}>
        <TextInput
          id="phone"
          type="tel"
          value={draft.phone}
          onChange={(e) => onChange({ phone: e.target.value })}
          autoComplete="tel"
          maxLength={40}
        />
      </Field>
      <Field error={errorOf("terms")}>
        <LegalConsent checked={draft.accepted} onChange={(accepted) => onChange({ accepted })} />
      </Field>
      <Button type="submit" fullWidth disabled={submitting}>
        {t(submitting ? "register.submitting" : "register.submit")}
      </Button>
    </>
  );
}
