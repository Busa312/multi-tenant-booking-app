-- R660: deleting a business account. The tenant goes offline at once and is
-- erased for good 30 days later, unless the platform admin restores it.
ALTER TABLE "tenant" ADD COLUMN "deletion_requested_at" TIMESTAMPTZ;
ALTER TABLE "tenant" ADD COLUMN "deletion_requested_by" TEXT;
ALTER TABLE "tenant" ADD CONSTRAINT "tenant_deletion_check" CHECK (
    ("deletion_requested_at" IS NULL AND "deletion_requested_by" IS NULL)
    OR ("deletion_requested_at" IS NOT NULL AND "deletion_requested_by" IN ('owner', 'admin'))
);
-- The eraser looks for the ones whose 30 days are up.
CREATE INDEX "tenant_deletion_requested_at_idx" ON "tenant"("deletion_requested_at")
    WHERE "deletion_requested_at" IS NOT NULL;

-- R660: an erased salon's invoices, kept for the platform's records.
-- Platform-wide (no tenant_id, so no RLS): the salon is gone and only the
-- platform reads them. booking_app gets access through
-- docker/postgres/init.sql's DEFAULT PRIVILEGES, as for contact_request.
CREATE TABLE "invoice_archive" (
    "id"                 UUID          NOT NULL,
    "former_tenant_id"   UUID          NOT NULL,
    "tenant_name"        TEXT          NOT NULL,
    "tenant_subdomain"   TEXT          NOT NULL,
    "order_id"           TEXT          NOT NULL,
    "kind"               TEXT          NOT NULL,
    "plan_id"            TEXT,
    "amount"             DECIMAL(10,2) NOT NULL,
    "extra_texts_amount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "period_start"       TIMESTAMPTZ,
    "period_end"         TIMESTAMPTZ,
    "status"             TEXT          NOT NULL,
    "flitt_payment_id"   TEXT,
    "card_masked"        TEXT,
    "failure_reason"     TEXT,
    "created_at"         TIMESTAMPTZ   NOT NULL,
    "settled_at"         TIMESTAMPTZ,
    "archived_at"        TIMESTAMPTZ   NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_archive_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "invoice_archive_order_id_key" ON "invoice_archive"("order_id");
CREATE INDEX "invoice_archive_former_tenant_id_idx" ON "invoice_archive"("former_tenant_id");

-- R670: the platform admin's authenticator-app secret (encrypted) and
-- recovery codes (hashed). Platform-wide, no tenant, no RLS. To reset 2FA
-- when the phone and the recovery codes are both lost: DELETE FROM admin_mfa;
-- the next sign-in sets it up again.
CREATE TABLE "admin_mfa" (
    "email_hash"           TEXT        NOT NULL,
    "secret_encrypted"     TEXT        NOT NULL,
    "recovery_code_hashes" TEXT[]      NOT NULL,
    "last_used_step"       BIGINT      NOT NULL DEFAULT 0,
    "enrolled_at"          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"           TIMESTAMPTZ NOT NULL,

    CONSTRAINT "admin_mfa_pkey" PRIMARY KEY ("email_hash")
);
