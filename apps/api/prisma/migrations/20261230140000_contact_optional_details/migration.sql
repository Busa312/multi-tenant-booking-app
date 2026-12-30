-- R580: the contact form asks only for a name and an email; the business's name
-- and a phone number are optional. NULL = not given.
ALTER TABLE "contact_request" ALTER COLUMN "business" DROP NOT NULL;
ALTER TABLE "contact_request" ALTER COLUMN "phone" DROP NOT NULL;
