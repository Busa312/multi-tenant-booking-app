"use client";

import { useMemo, useState, type FormEvent } from "react";
import { translator, type Messages } from "@/i18n/locales";
import { resendLink } from "@/lib/actions";
import { isTextableNumber } from "@/lib/phone";

export function ResendLinkForm({ messages }: { messages: Messages }) {
  const t = useMemo(() => translator(messages), [messages]);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isDone, setIsDone] = useState(false);
  // Checked here rather than by the browser, whose bubble ignores the site's language
  const [invalid, setInvalid] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isTextableNumber(phoneNumber)) {
      setInvalid(true);
      return;
    }
    setIsSending(true);
    await resendLink(phoneNumber.trim());
    setIsSending(false);
    setIsDone(true);
  };

  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-5">
      <h1 className="text-4xl font-semibold tracking-tight text-balance">{t("manage.resend.heading")}</h1>

      {isDone ? (
        <p className="alert alert-soft alert-success" role="status">
          {t("manage.resend.done")}
        </p>
      ) : (
        <form className="flex flex-col gap-4 rounded-box bg-base-200 p-6" onSubmit={submit} noValidate>
          <p className="text-pretty text-base-content/65">{t("manage.resend.hint")}</p>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t("manage.resend.phone")}</span>
            <input
              className={`input input-lg w-full ${invalid ? "input-error" : ""}`}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+995 555 12 34 56"
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? "resend-phone-error" : undefined}
              value={phoneNumber}
              onChange={(event) => {
                setPhoneNumber(event.target.value);
                setInvalid(false);
              }}
            />
            {invalid && (
              <span id="resend-phone-error" className="text-sm font-medium text-error">
                {t("booking.details.phoneInvalid")}
              </span>
            )}
          </label>
          <button type="submit" className="btn btn-primary" disabled={isSending}>
            {isSending ? t("manage.resend.submitting") : t("manage.resend.submit")}
          </button>
        </form>
      )}
    </section>
  );
}
