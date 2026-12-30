import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "@booking/api-client";
import type { AccountDeletionPreview } from "@booking/shared-types";
import { useI18n } from "../i18n/I18nContext.js";
import { cmsApiClient } from "../lib/api.js";
import { platformContactEmail } from "../lib/brand.js";
import { formatInstantDate } from "../lib/tenantTime.js";
import { Modal } from "./Modal.js";
import { Alert, Button, Field, TextInput } from "./ui/index.js";

const DAY_MS = 24 * 60 * 60_000;

interface DeleteAccountModalProps {
  /** The account's address (subdomain), typed again to confirm. */
  subdomain: string;
  timezone: string;
  /** Paid time not yet used (ISO), if any: it isn't refunded, and cancelling instead keeps it. */
  paidThrough: string | null;
  onClose: () => void;
  /** The account is gone (every session ended); `eraseAt` is when it is erased for good. */
  onDeleted: (eraseAt: string) => void;
}

/**
 * R660: deleting the business account. Says what happens at once and when
 * it's erased for good, how many customers are still booked (they aren't
 * told), and asks for its address (subdomain) and the owner's password.
 */
export function DeleteAccountModal({ subdomain, timezone, paidThrough, onClose, onDeleted }: DeleteAccountModalProps) {
  const { t, lang } = useI18n();
  const [preview, setPreview] = useState<AccountDeletionPreview | null>(null);
  const [typedSubdomain, setTypedSubdomain] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function load() {
    // Without it, the modal still works; only the count of upcoming bookings is missing.
    cmsApiClient.getAccountDeletionPreview().then(setPreview, () => undefined);
  }

  useEffect(load, []);

  const confirmed = typedSubdomain.trim().toLowerCase() === subdomain.toLowerCase();
  const eraseDate = formatInstantDate(new Date(Date.now() + (preview?.eraseAfterDays ?? 30) * DAY_MS).toISOString(), timezone, lang);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!confirmed || !password || busy) return;
    setError(null);
    setBusy(true);
    try {
      const { eraseAt } = await cmsApiClient.deleteAccount({ subdomain: typedSubdomain, password });
      onDeleted(eraseAt);
    } catch (caught) {
      const status = caught instanceof ApiError ? caught.status : 0;
      setError(t(status === 403 ? "account.errPassword" : status === 400 ? "account.errSubdomain" : status === 429 ? "account.errLocked" : "account.errDelete"));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t("account.modalTitle")}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("common.goBack")}
          </Button>
          <Button type="submit" form="delete-account" danger disabled={!confirmed || !password || busy}>
            {busy ? t("account.deleting") : t("account.confirmButton")}
          </Button>
        </>
      }
    >
      <form id="delete-account" onSubmit={handleSubmit} noValidate>
        <p className="font-medium">{t("account.rightAway")}</p>
        <ul className="mt-1 mb-4 list-disc space-y-1 ps-5 text-base-content/80">
          <li>{t("account.offline")}</li>
          <li>{t("account.signedOut")}</li>
          <li>{t("account.billing")}</li>
        </ul>
        <p className="mb-4 text-base-content/80">{t("account.eraseNote", { date: eraseDate, email: platformContactEmail })}</p>
        {paidThrough && (
          <p className="mb-4 text-base-content/80">{t("account.noRefund", { date: formatInstantDate(paidThrough, timezone, lang) })}</p>
        )}
        {preview !== null && preview.upcomingBookings > 0 && (
          <Alert variant="warning">{t("account.upcoming", { count: preview.upcomingBookings })}</Alert>
        )}

        <Field label={t("account.subdomainLabel", { subdomain })} htmlFor="delete-subdomain">
          <TextInput
            id="delete-subdomain"
            value={typedSubdomain}
            onChange={(e) => setTypedSubdomain(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={subdomain}
          />
        </Field>
        <Field label={t("account.passwordLabel")} htmlFor="delete-password" flush={!error}>
          <TextInput
            id="delete-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </Field>
        {error && <Alert flush>{error}</Alert>}
      </form>
    </Modal>
  );
}
