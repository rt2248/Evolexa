-- Job Ingestion Foundation Migration (Milestone 1)
-- Adds job_sources registry, deduplication/attribution/staleness columns on job_listings,
-- and relaxes overly strict NOT NULL/default constraints for global external feeds.

-- 1. Source registry table (companies on ATS boards, remote boards, regional aggregators)
CREATE TABLE IF NOT EXISTS job_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider TEXT NOT NULL,
    source_key TEXT NOT NULL,
    display_name TEXT NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    last_synced_at TIMESTAMP WITH TIME ZONE,
    last_status TEXT NOT NULL DEFAULT 'never',
    last_error TEXT,
    job_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_job_sources_provider_key UNIQUE (provider, source_key)
);

CREATE INDEX IF NOT EXISTS idx_job_sources_enabled
    ON job_sources (is_enabled, provider);

-- 2. Extend job_listings for multi-source ingestion, attribution, deduplication, and soft expiry
ALTER TABLE job_listings
    ADD COLUMN IF NOT EXISTS source TEXT,
    ADD COLUMN IF NOT EXISTS source_key TEXT,
    ADD COLUMN IF NOT EXISTS external_id TEXT,
    ADD COLUMN IF NOT EXISTS source_url TEXT,
    ADD COLUMN IF NOT EXISTS dedup_hash TEXT,
    ADD COLUMN IF NOT EXISTS raw_location TEXT,
    ADD COLUMN IF NOT EXISTS department TEXT,
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- 3. Relax constraints that break real-world global external feeds
--    (jobMatchingEngine natively treats experience_level = NULL as unspecified)
ALTER TABLE job_listings
    ALTER COLUMN experience_level DROP NOT NULL,
    ALTER COLUMN work_mode DROP NOT NULL,
    ALTER COLUMN compensation_currency DROP DEFAULT;

-- 4. Uniqueness & query performance indexes
CREATE UNIQUE INDEX IF NOT EXISTS uq_job_listings_source_external_id
    ON job_listings (source, external_id)
    WHERE source IS NOT NULL AND external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_job_listings_dedup_hash
    ON job_listings (dedup_hash)
    WHERE dedup_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_job_listings_active_posted_date
    ON job_listings (is_active, posted_date DESC);

CREATE INDEX IF NOT EXISTS idx_job_listings_source_active
    ON job_listings (source, is_active)
    WHERE source IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_job_listings_source_key_active
    ON job_listings (source, source_key, is_active)
    WHERE source IS NOT NULL AND source_key IS NOT NULL;
