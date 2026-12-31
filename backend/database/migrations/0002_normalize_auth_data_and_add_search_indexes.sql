DO $migration$
BEGIN
  IF EXISTS (
    SELECT lower(btrim(email, E' \t\n\r\f'))
    FROM users
    GROUP BY lower(btrim(email, E' \t\n\r\f'))
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot normalize user emails: duplicate addresses exist after trimming and lowercasing';
  END IF;
END
$migration$;

UPDATE users
SET email = lower(btrim(email, E' \t\n\r\f'))
WHERE email <> lower(btrim(email, E' \t\n\r\f'));

ALTER TABLE users
  ADD CONSTRAINT users_email_normalized_check
  CHECK (email = lower(btrim(email, E' \t\n\r\f')));

ALTER TABLE refresh_tokens DROP CONSTRAINT refresh_tokens_token_hash_check;
ALTER TABLE refresh_tokens
  ALTER COLUMN token_hash TYPE text USING rtrim(token_hash::text);
ALTER TABLE refresh_tokens
  ADD CONSTRAINT refresh_tokens_token_hash_hex_check
  CHECK (length(token_hash) = 64 AND token_hash ~ '^[0-9a-f]{64}$');

ALTER TABLE password_reset_tokens DROP CONSTRAINT password_reset_tokens_token_hash_check;
ALTER TABLE password_reset_tokens
  ALTER COLUMN token_hash TYPE text USING rtrim(token_hash::text);
ALTER TABLE password_reset_tokens
  ADD CONSTRAINT password_reset_tokens_token_hash_hex_check
  CHECK (length(token_hash) = 64 AND token_hash ~ '^[0-9a-f]{64}$');

CREATE OR REPLACE FUNCTION evenza_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;

CREATE TRIGGER users_set_updated_at
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION evenza_set_updated_at();

CREATE TRIGGER event_categories_set_updated_at
BEFORE UPDATE ON event_categories
FOR EACH ROW EXECUTE FUNCTION evenza_set_updated_at();

CREATE TRIGGER events_set_updated_at
BEFORE UPDATE ON events
FOR EACH ROW EXECUTE FUNCTION evenza_set_updated_at();

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX events_title_trgm_idx ON events USING gin (title gin_trgm_ops);
