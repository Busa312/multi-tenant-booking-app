import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ApiError } from "@booking/api-client";
import { useAuth } from "../auth/AuthContext.js";
import { useI18n } from "../i18n/I18nContext.js";
import { cmsApiClient } from "../lib/api.js";
import { formatInstantDate } from "../lib/tenantTime.js";
import { AuthLayout } from "../components/AuthLayout.js";
import { Alert, Button, Field, Icon, InputGroup, TextInput } from "../components/ui/index.js";
import { runningInstalled } from "../lib/installPrompt.js";
import { platformContactEmail } from "../lib/brand.js";

const PUBLIC_SITE_BASE_DOMAIN = import.meta.env.VITE_PUBLIC_SITE_BASE_DOMAIN as string | undefined;

export function LoginPage() {
  const [subdomain, setSubdomain] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { login, sessionExpired } = useAuth();
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  // R660: arriving from deleting the account — the date it is erased, already formatted.
  const accountDeleted = (useLocation().state as { accountDeleted?: string } | null)?.accountDeleted ?? null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      login(await cmsApiClient.login({ subdomain, email, password }));
      navigate("/");
    } catch (err) {
      // R660: the right password for a deleted account — say so, and until when it can be restored
      const body = err instanceof ApiError ? (err.body as { code?: string; eraseAt?: string } | undefined) : undefined;
      if (body?.code === "account_deleted" && body.eraseAt) {
        setError(t("login.errorDeleted", { date: deletedDate(body.eraseAt, lang), email: platformContactEmail }));
        return;
      }
      // R330: a locked account (too many failures) says so, rather than "wrong password" forever
      setError(
        t(
          err instanceof ApiError
            ? err.status === 429
              ? "login.errorLocked"
              : "login.errorInvalid"
            : "common.somethingWrong",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      headline={t("login.artHeadline")}
      artSub={t("login.artSub")}
      title={t("login.title")}
      subtitle={t("login.subtitle")}
      onSubmit={handleSubmit}
    >
      <Field label={t("login.workspaceLabel")} htmlFor="subdomain">
        <InputGroup
          id="subdomain"
          type="text"
          value={subdomain}
          onChange={(e) => setSubdomain(e.target.value)}
          placeholder={t("login.workspacePlaceholder")}
          required
          suffix={PUBLIC_SITE_BASE_DOMAIN ? `.${PUBLIC_SITE_BASE_DOMAIN}` : undefined}
        />
      </Field>

      <Field label={t("login.emailLabel")} htmlFor="email">
        <TextInput
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t("login.emailPlaceholder")}
          required
        />
      </Field>

      <Field label={t("login.passwordLabel")} htmlFor="password">
        <TextInput
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={t("common.passwordPlaceholder")}
          autoComplete="current-password"
          required
        />
      </Field>
      {/* R310 */}
      <div className="-mt-2 mb-4 text-right">
        <Link to="/forgot-password" className="link link-hover text-sm">
          {t("login.forgot")}
        </Link>
      </div>

      {/* Says why they're back here, rather than leaving a timed-out session
          looking like the app forgot them. A live credential error wins. */}
      {accountDeleted && !error && (
        <Alert variant="success">{t("login.accountDeleted", { date: accountDeleted, email: platformContactEmail })}</Alert>
      )}
      {sessionExpired && !accountDeleted && !error && <Alert variant="warning">{t("login.sessionExpired")}</Alert>}
      {error && <Alert>{error}</Alert>}

      <Button type="submit" fullWidth disabled={submitting}>
        {submitting ? t("login.submitting") : t("login.submit")}
        <Icon name="arrow_forward" size={19} />
      </Button>

      {/* R620: not inside the installed app itself */}
      {!runningInstalled() && (
        <div className="mt-5 text-center">
          <Link to="/install" className="link link-hover inline-flex items-center gap-1.5 text-sm">
            <Icon name="download" size={18} />
            {t("login.getApp")}
          </Link>
        </div>
      )}
    </AuthLayout>
  );
}

/** The day a deleted account is erased, on the viewer's own calendar (no salon time zone before signing in). */
function deletedDate(iso: string, lang: string): string {
  return formatInstantDate(iso, Intl.DateTimeFormat().resolvedOptions().timeZone, lang);
}
