-- R710: which businesses a sign-in looks at first. Only an owner's email is
-- known to be theirs (they entered the code sent to it, R730, or platform
-- staff typed it, R430); a staff invite can carry anyone's. Ordered by last
-- use alone, a stranger who registered 20 businesses and gave someone's email
-- a login in each could push that person's own business off the list.
--
-- So: the email's own businesses first, the last used first; then staff
-- logins, the oldest first, which newer ones can never get ahead of.
CREATE OR REPLACE FUNCTION "login_tenant_ids"("login_email" TEXT)
RETURNS TABLE ("tenant_id" UUID)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT u."tenant_id"
  FROM public."tenant_user" AS u
  WHERE u."email" = "login_email" AND u."is_active"
  ORDER BY
    (u."role" = 'owner') DESC,
    CASE WHEN u."role" = 'owner' THEN u."last_login_at" END DESC NULLS LAST,
    u."created_at",
    u."id"
  LIMIT 20
$$;
