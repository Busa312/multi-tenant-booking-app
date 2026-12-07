-- R690: the version (publication date) of the Terms of Service and Data
-- Processing Agreement a business accepted by sending the contact form.
-- null = sent from a page from before R690.
ALTER TABLE "contact_request" ADD COLUMN "terms_version" TEXT;
ALTER TABLE "contact_request" ADD CONSTRAINT "contact_request_terms_version_check"
    CHECK ("terms_version" IS NULL OR "terms_version" ~ '^\d{4}-\d{2}-\d{2}$');
