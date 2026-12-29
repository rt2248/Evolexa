-- Add flexible custom_links JSONB array for arbitrary profile links beyond the 4 default slots.
ALTER TABLE user_profiles
ADD COLUMN IF NOT EXISTS custom_links JSONB NOT NULL DEFAULT '[]'::jsonb;
