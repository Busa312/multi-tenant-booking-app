-- R730: a business that registered itself. All null for one the platform admin
-- created: `self_registered_at` is what tells the two apart.
ALTER TABLE "tenant"
  ADD COLUMN "self_registered_at" TIMESTAMPTZ,
  ADD COLUMN "contact_phone" TEXT,
  ADD COLUMN "terms_version" TEXT,
  -- when platform staff were told it sends unusually many texts during its trial (R500)
  ADD COLUMN "sms_alert_sent_at" TIMESTAMPTZ;
