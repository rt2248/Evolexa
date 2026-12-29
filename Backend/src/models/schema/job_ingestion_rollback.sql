-- Rollback for Job Ingestion Foundation Migration (Milestone 1)

DROP INDEX IF EXISTS idx_job_listings_source_key_active;
DROP INDEX IF EXISTS idx_job_listings_source_active;
DROP INDEX IF EXISTS idx_job_listings_active_posted_date;
DROP INDEX IF EXISTS idx_job_listings_dedup_hash;
DROP INDEX IF EXISTS uq_job_listings_source_external_id;

ALTER TABLE job_listings
    ALTER COLUMN compensation_currency SET DEFAULT 'INR';

ALTER TABLE job_listings
    DROP COLUMN IF EXISTS updated_at,
    DROP COLUMN IF EXISTS last_seen_at,
    DROP COLUMN IF EXISTS is_active,
    DROP COLUMN IF EXISTS department,
    DROP COLUMN IF EXISTS raw_location,
    DROP COLUMN IF EXISTS dedup_hash,
    DROP COLUMN IF EXISTS source_url,
    DROP COLUMN IF EXISTS external_id,
    DROP COLUMN IF EXISTS source_key,
    DROP COLUMN IF EXISTS source;

DROP INDEX IF EXISTS idx_job_sources_enabled;
DROP TABLE IF EXISTS job_sources;
