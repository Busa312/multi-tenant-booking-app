import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LEGAL_VERSION, type StartRegistrationResponse } from "@booking/shared-types";
import { useAuth } from "../auth/AuthContext.js";
import { useI18n } from "../i18n/I18nContext.js";
import { cmsApiClient } from "../lib/api.js";
import { passwordProblem } from "../lib/passwordRules.js";
import { registrationFailure, type FieldProblem, type RegistrationDraft } from "../lib/registration.js";
import { useLangParam } from "../lib/useLangParam.js";
import { useRegistrationAddress } from "../lib/useRegistrationAddress.js";
import { AuthLayout } from "../components/AuthLayout.js";
import { RegisterCode } from "../components/RegisterCode.js";
import { RegisterForm } from "../components/RegisterForm.js";
import { Alert } from "../components/ui/index.js";

const EMPTY: RegistrationDraft = { businessName: "", email: "", password: "", phone: "", accepted: false };

/**
 * R730: a business owner registers their business. The form, then the code
 * emailed to them; with it the business exists and they're in the setup guide.
 */
export function RegisterPage() {
  useLangParam();
  const { t, lang, messages } = useI18n();
  const { login } = useAuth();
  const navigate = useNavigate();
  const [draft, setDraft] = useState(EMPTY);
  const address = useRegistrationAddress(draft.businessName);
  // Set once the code is on its way
  const [sent, setSent] = useState<StartRegistrationResponse | null>(null);
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function backToForm() {
    setSent(null);
    setCode("");
    setError(null);
  }

  async function attempt(action: () => Promise<void>) {
    setError(null);
    setProblem(null);
    setSubmitting(true);
    try {
      await action();
    } catch (err) {
      const failure = registrationFailure(err, messages);
      if (failure.kind === "field") {
        // Also when someone took the address while the code was on its way
        backToForm();
        setProblem(failure.problem);
      } else if (failure.kind === "code") {
        setCode("");
        setError(`register.code_${failure.reason}`);
      } else {
        setError(failure.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function register() {
    const weak = passwordProblem(draft.password, draft.password);
    if (weak) {
      setProblem({ field: "password", message: weak });
      return;
    }
    if (!draft.accepted) {
      setProblem({ field: "terms", message: "register.problems.terms_missing" });
      return;
    }
    await attempt(async () => {
      const { businessName, email, password, phone } = draft;
      const subdomain = await address.settle();
      if (!subdomain) {
        setProblem({ field: "subdomain", message: "register.problems.subdomain_invalid" });
        return;
      }
      setSent(
        await cmsApiClient.startRegistration({
          businessName,
          email,
          password,
          phone,
          subdomain,
          acceptedTermsVersion: LEGAL_VERSION,
          locale: lang,
        }),
      );
    });
  }

  async function confirm(registrationId: string) {
    await attempt(async () => {
      login(await cmsApiClient.confirmRegistration({ registrationId, code }));
      navigate("/setup");
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void (sent ? confirm(sent.registrationId) : register());
  }

  return (
    <AuthLayout
      headline={t("register.artHeadline")}
      artSub={t("register.artSub")}
      title={t(sent ? "register.codeTitle" : "register.title")}
      subtitle={sent ? t("register.codeSubtitle", { email: draft.email.trim() }) : t("register.subtitle")}
      onSubmit={handleSubmit}
    >
      {error && <Alert>{t(error)}</Alert>}
      {sent ? (
        <RegisterCode
          key={sent.expiresAt}
          code={code}
          onCode={setCode}
          address={address.address}
          devCode={sent.devCode}
          submitting={submitting}
          onBack={backToForm}
          onResend={() =>
            void attempt(async () => {
              setSent(await cmsApiClient.resendRegistrationCode({ registrationId: sent.registrationId, locale: lang }));
              setCode("");
            })
          }
        />
      ) : (
        <>
          <RegisterForm
            draft={draft}
            onChange={(change) => {
              setDraft({ ...draft, ...change });
              setProblem(null);
            }}
            address={{
              ...address,
              edit: (typed) => {
                address.edit(typed);
                setProblem(null);
              },
            }}
            problem={problem}
            submitting={submitting}
          />
          <p className="mt-5 text-center text-sm">
            {t("register.haveAccount")}{" "}
            <Link to="/login" className="link">
              {t("login.submit")}
            </Link>
          </p>
        </>
      )}
    </AuthLayout>
  );
}
