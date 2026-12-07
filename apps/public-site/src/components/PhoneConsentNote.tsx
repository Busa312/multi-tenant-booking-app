"use client";

import Link from "next/link";
import type { Translate } from "@/i18n/locales";
import { useLocaleHref } from "@/lib/useLocaleHref";

interface PhoneConsentNoteProps {
  t: Translate;
}

/**
 * R340: confirming the phone number is where a customer accepts the terms of
 * use (and is pointed to the privacy policy) — said beside the number and
 * again where the code is entered. The pages open in a new tab, so the
 * booking in progress isn't lost.
 */
export function PhoneConsentNote({ t }: PhoneConsentNoteProps) {
  const href = useLocaleHref();
  return (
    <p className="text-xs text-base-content/65">
      {t("booking.consent.before")}
      <Link className="link" href={href("/terms")} target="_blank">
        {t("legal.termsTitle")}
      </Link>
      {t("booking.consent.middle")}
      <Link className="link" href={href("/privacy")} target="_blank">
        {t("legal.privacyTitle")}
      </Link>
      {t("booking.consent.after")}
    </p>
  );
}
