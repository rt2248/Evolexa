-- Migration: Google OAuth 2.0 Sign-In Foundation
-- Allows passwordless Google-authenticated accounts and links verified Google identities to users.

ALTER TABLE users
ADD COLUMN IF NOT EXISTS google_id TEXT UNIQUE DEFAULT NULL,
ADD COLUMN IF NOT EXISTS auth_provider TEXT NOT NULL DEFAULT 'local';

ALTER TABLE users
ALTER COLUMN password_hash DROP NOT NULL;
