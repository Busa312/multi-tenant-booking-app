"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Translate } from "@/i18n/locales";
import { startVerification, verifyPhone, type FailureReason } from "@/lib/actions";
import { BTN_BACK, BTN_NEXT, FOOTER, LABEL, STEP, STEP_HEADING, STEP_HINT } from "@/lib/wizardClasses";
import type { CodeSent } from "@/lib/wizard-storage";
import { OtpInput } from "./OtpInput";
import { PhoneConsentNote } from "./PhoneConsentNote";

interface StepVerifyProps {
  phoneNumber: string;
  /** The last code sent (kept by the wizard, so it outlives this step). */
  codeSent: CodeSent | null;
  onCodeSent: (sent: CodeSent) => void;
  /** Hands the single-use token back so the booking can present it. */
  onVerified: (verificationToken: string) => void;
  /** The booking itself is being made with the token just handed back. */
  isBooking: boolean;
  /** Why that booking failed, if it did. The token is spent by then, so a new code is needed. */
  bookingError: FailureReason | null;
  onBack: () => void;
  /** Back to the details step to correct the number. */
  onChangeNumber: () => void;
  t: Translate;
}

const CODE_LENGTH = 6;

/** No resend sooner than this after the last send. The API enforces the same minute. */
const RESEND_COOLDOWN_MS = 60_000;
/** A code with less life left than this is replaced on arrival rather than reused. */
const REUSE_MARGIN_MS = 60_000;

/**
 * Proves the customer owns the number before an appointment is taken in their
 * name.
 *
 * SMS delivery is mocked, so the API hands the code back and it is shown on
 * screen. That block disappears on its own once a provider is wired in — the
 * response simply stops carrying `devCode` — so nothing here needs revisiting.
 */
export function StepVerify({
  phoneNumber,
  codeSent,
  onCodeSent,
  onVerified,
  isBooking,
  bookingError,
  onBack,
  onChangeNumber,
  t,
}: StepVerifyProps) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // The API refused a send as too soon (a refresh lost our own record of the
  // last one): count down to when it allows the next.
  const [blockedUntil, setBlockedUntil] = useState<number | null>(null);

  // The code checked out but the booking after it didn't: say so here, where
  // the customer is, and clear the spent code so the next one starts clean.
  useEffect(() => {
    if (!bookingError) return;
    setCode("");
    setError(t(bookingError === "blocked" ? "booking.blocked" : "booking.verify.bookingFailed"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingError]);

  // Only a code sent to *this* number counts — the customer may have gone
  // back and changed it.
  const sent = codeSent?.phoneNumber === phoneNumber ? codeSent : null;
  const nextSendAt = Math.max(sent ? sent.sentAt + RESEND_COOLDOWN_MS : 0, blockedUntil ?? 0);
  const cooldownLeft = Math.max(0, Math.ceil((nextSendAt - now) / 1000));

  // Ticks only while the resend button is counting down.
  useEffect(() => {
    if (cooldownLeft === 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [cooldownLeft]);

  const send = async () => {
    setIsSending(true);
    setError(null);
    const result = await startVerification(phoneNumber);
    setIsSending(false);
    if (!result.ok) {
      if (result.reason === "cooldown") {
        const at = Date.now();
        setNow(at);
        setBlockedUntil(at + result.retryAfterSeconds * 1000);
        return;
      }
      // R380: not a failure to retry — the salon wants a call instead; a number no text reaches needs changing
      setError(
        t(
          result.reason === "blocked"
            ? "booking.blocked"
            : result.reason === "invalid"
              ? "booking.verify.invalidNumber"
              : "booking.verify.sendFailed",
        ),
      );
      return;
    }
    setBlockedUntil(null);
    const sentAt = Date.now();
    setNow(sentAt);
    onCodeSent({ phoneNumber, sentAt, expiresAt: result.expiresAt, devCode: result.devCode });
  };

  // Sent on arrival, so the customer isn't asked to press anything first —
  // unless a code for this number is still good (they came back from the
  // previous step, or switched language): then that one stands, and nothing
  // is spent from the number's hourly allowance.
  //
  // Once per arrival: StrictMode runs effects twice in development, and two
  // sends would spend two of the number's hourly codes.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current) return;
    arrived.current = true;
    const reusable = sent && Date.parse(sent.expiresAt) - Date.now() > REUSE_MARGIN_MS;
    if (!reusable) void send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A ref, not the state: the last digit and a quick Enter can land in the
  // same tick, before `isVerifying` re-renders — one code is checked once.
  const verifying = useRef(false);

  const verify = async (entered: string) => {
    if (verifying.current || entered.length !== CODE_LENGTH) return;
    verifying.current = true;
    setIsVerifying(true);
    setError(null);
    const result = await verifyPhone(phoneNumber, entered);
    verifying.current = false;
    setIsVerifying(false);

    if (!result.ok) {
      setError(t("booking.verify.wrongCode"));
      setCode("");
      return;
    }
    onVerified(result.verificationToken);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void verify(code);
  };

  return (
    <section className={STEP}>
      <h2 className={STEP_HEADING}>{t("booking.verify.heading")}</h2>
      {/* "We've sent…" only once a code has gone — never above a send that failed */}
      <p className={STEP_HINT}>
        {sent
          ? t("booking.verify.hint", { phoneNumber })
          : isSending
            ? t("booking.verify.sendingTo", { phoneNumber })
            : t("booking.verify.notSent", { phoneNumber })}{" "}
        <button type="button" className="link link-primary" onClick={onChangeNumber}>
          {t("booking.verify.changeNumber")}
        </button>
      </p>

      {sent?.devCode && (
        <p className="alert alert-soft alert-info">
          {t("booking.verify.devCode")} <strong className="font-mono text-lg tracking-[0.3em]">{sent.devCode}</strong>
        </p>
      )}

      <form className="flex flex-col gap-4" onSubmit={submit}>
        <div className="flex flex-col items-center gap-2">
          <p id="otp-label" className={LABEL}>
            {t("booking.verify.codeLabel")}
          </p>
          {/* The last digit submits on its own; the button stays for anyone who expects one. */}
          <OtpInput
            length={CODE_LENGTH}
            value={code}
            onChange={(next) => {
              setCode(next);
              if (next) setError(null);
            }}
            onComplete={(entered) => void verify(entered)}
            disabled={isVerifying}
            labelledBy="otp-label"
            digitLabel={(position) => t("booking.verify.digit", { position, total: CODE_LENGTH })}
          />
        </div>

        {error && (
          <p className="alert alert-soft alert-error" role="alert">
            {error}
          </p>
        )}

        {!error && blockedUntil !== null && cooldownLeft > 0 && (
          <p className="alert alert-soft alert-info" role="status">
            {t("booking.verify.recentlySent")}
          </p>
        )}

        {/* R340: verifying is where the terms are accepted */}
        <PhoneConsentNote t={t} />

        <div className={FOOTER}>
          <button type="button" className={`${BTN_BACK} mr-auto`} onClick={onBack} disabled={isVerifying}>
            {t("common.back")}
          </button>
          <button
            type="button"
            className="btn btn-outline border-base-300 tabular-nums"
            onClick={send}
            disabled={isSending || isVerifying || isBooking || cooldownLeft > 0}
          >
            {isSending
              ? t("booking.verify.sending")
              : cooldownLeft > 0
                ? t("booking.verify.resendIn", { seconds: cooldownLeft })
                : t("booking.verify.resend")}
          </button>
          <button
            type="submit"
            className={BTN_NEXT}
            disabled={isVerifying || isBooking || code.length !== CODE_LENGTH}
          >
            {/* Still busy while the booking is made with the fresh token */}
            {isVerifying || isBooking ? t("booking.verify.verifying") : t("booking.verify.submit")}
          </button>
        </div>
      </form>
    </section>
  );
}
