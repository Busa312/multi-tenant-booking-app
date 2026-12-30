import { useEffect, useState } from "react";
import { useI18n } from "../i18n/I18nContext.js";
import { siteAddressSuffix } from "../lib/publicSiteUrl.js";
import { Alert, Button, Field, TextInput } from "./ui/index.js";

interface RegisterCodeProps {
  code: string;
  onCode: (code: string) => void;
  /** The booking site's address about to be created, for a last look: it can't be changed later. */
  address: string;
  /** Development without a mail provider: the code itself. */
  devCode: string | null;
  submitting: boolean;
  onResend: () => void;
  /** Back to the form, to change the email. */
  onBack: () => void;
}

/** The API sends one a minute. */
const RESEND_AFTER_SECONDS = 60;

/** R730: the six digits from the email. Mounted anew for each code sent, which restarts the wait. */
export function RegisterCode({ code, onCode, address, devCode, submitting, onResend, onBack }: RegisterCodeProps) {
  const { t } = useI18n();
  const [wait, setWait] = useState(RESEND_AFTER_SECONDS);

  useEffect(() => {
    if (wait === 0) return undefined;
    const timer = setTimeout(() => setWait(wait - 1), 1_000);
    return () => clearTimeout(timer);
  }, [wait]);

  return (
    <>
      <p className="mb-4 text-sm break-words">{t("register.codeSite", { address: `${address}${siteAddressSuffix() ?? ""}` })}</p>
      <Field label={t("register.code")} htmlFor="code" hint={t("register.codeHint")}>
        <TextInput
          id="code"
          className="text-center font-display text-2xl tracking-widest tabular-nums"
          value={code}
          onChange={(e) => onCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          required
        />
      </Field>
      {devCode && <Alert variant="warning">{t("register.devCode", { code: devCode })}</Alert>}
      <Button type="submit" fullWidth disabled={submitting || code.length !== 6}>
        {t(submitting ? "register.confirming" : "register.confirm")}
      </Button>
      <div className="mt-3 flex flex-wrap justify-between gap-2">
        <Button variant="ghost" size="sm" disabled={submitting} onClick={onBack}>
          {t("register.changeEmail")}
        </Button>
        <Button variant="ghost" size="sm" disabled={submitting || wait > 0} onClick={onResend}>
          {wait > 0 ? t("register.resendIn", { seconds: wait }) : t("register.resend")}
        </Button>
      </div>
    </>
  );
}
