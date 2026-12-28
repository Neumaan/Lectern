SET lock_timeout = '1s';
SET statement_timeout = '5s';

BEGIN;

ALTER TABLE app.users
  ADD COLUMN clerk_status_event_at bigint,
  ADD COLUMN clerk_status_updated_at bigint,
  ADD COLUMN clerk_deleted boolean NOT NULL DEFAULT false;

-- The migration role uses the existing account_directory policies to find the linked owner.
-- The runtime role receives only EXECUTE. The Operations tenant can record delivery and update
-- the linked owner atomically while tenant_isolation still governs direct table access.
CREATE FUNCTION app.apply_clerk_account_status(
  p_subject text, p_status text, p_event_at bigint, p_updated_at bigint, p_deleted boolean
)
RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  UPDATE app.users AS account
  SET status = CASE WHEN p_deleted THEN 'disabled' ELSE p_status END,
      clerk_status_event_at = p_event_at,
      clerk_status_updated_at = p_updated_at,
      clerk_deleted = p_deleted
  FROM app.identity_links AS link
  WHERE link.user_id = account.id AND link.provider = 'clerk' AND link.subject = p_subject
    AND NOT account.clerk_deleted
    -- Prefer a ban when event and object timestamps tie. A deletion is permanent for this identity.
    AND (p_deleted OR account.clerk_status_event_at IS NULL OR
      (p_updated_at, p_event_at, p_status = 'disabled') >
        (account.clerk_status_updated_at, account.clerk_status_event_at, account.status = 'disabled'))
$$;

REVOKE ALL ON FUNCTION app.apply_clerk_account_status(text, text, bigint, bigint, boolean) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
    GRANT EXECUTE ON FUNCTION app.apply_clerk_account_status(text, text, bigint, bigint, boolean) TO slides_app;
  END IF;
END $$;

COMMIT;
