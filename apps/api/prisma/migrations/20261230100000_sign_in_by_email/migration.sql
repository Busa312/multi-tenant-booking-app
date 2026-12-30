-- R710: signing in to the CMS takes an email and a password, no longer the
-- business's subdomain.

-- Staff invites used to store the email exactly as typed, while signing in
-- lowercases it, so such a login couldn't sign in again. Left as it is when
-- the business already has that email in lowercase (unique per tenant).
UPDATE "tenant_user" AS u
SET "email" = lower(btrim(u."email"))
WHERE u."email" <> lower(btrim(u."email"))
  AND NOT EXISTS (
    SELECT 1 FROM "tenant_user" AS other
    WHERE other."tenant_id" = u."tenant_id"
      AND other."id" <> u."id"
      AND lower(btrim(other."email")) = lower(btrim(u."email"))
  );

CREATE INDEX "tenant_user_email_idx" ON "tenant_user"("email");

-- `tenant_user` is under RLS and no tenant is known yet when someone signs in,
-- so the runtime role can't search it by email. This is the one way across:
-- it runs as the table's owner (exempt from RLS) and answers only WHICH
-- businesses have an active login with this email — never the login itself.
-- The API then reads each login inside that business's own context
-- (PrismaService.forTenant), policies and all.
--
-- Most recently used first and at most 20: each one costs the sign-in a bcrypt
-- check, and invites nobody has ever used mustn't crowd out real logins.
-- search_path is pinned, as for any SECURITY DEFINER function.
CREATE FUNCTION "login_tenant_ids"("login_email" TEXT)
RETURNS TABLE ("tenant_id" UUID)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT u."tenant_id"
  FROM public."tenant_user" AS u
  WHERE u."email" = "login_email" AND u."is_active"
  ORDER BY u."last_login_at" DESC NULLS LAST, u."created_at", u."id"
  LIMIT 20
$$;
