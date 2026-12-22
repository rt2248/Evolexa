-- Rollback: Google OAuth 2.0 Sign-In Foundation
-- Note: Re-applying NOT NULL on password_hash requires no passwordless Google-only rows to exist.

ALTER TABLE users
DROP COLUMN IF EXISTS google_id,
DROP COLUMN IF EXISTS auth_provider;

ALTER TABLE users
ALTER COLUMN password_hash SET NOT NULL;
