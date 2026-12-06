-- Migration Rollback: Evolexa Career Strategist AI Admission & Dispatch Subsystem
-- Milestone: Phase 1.3 - Unit 1: Database Foundation
-- File: Backend/src/models/schema/ai_admission_and_dispatch_rollback.sql
--
-- Safety Invariant: Drops tables in strict reverse foreign-key order using RESTRICT.
-- Banned broad CASCADE to guarantee that unrelated pre-existing schema objects are never touched.

-- 1. Drop child table (Level 3: Dispatch Attempts)
-- Automatically removes its owned indexes and constraints (chk_8 through chk_13, uq_attempts_request_sequence, fk_attempts_request_id)
DROP TABLE IF EXISTS ai_dispatch_attempts RESTRICT;

-- 2. Drop intermediate table (Level 2: Usage Requests)
-- Cleanly removes foreign key reference to users.id and owned indexes
DROP TABLE IF EXISTS ai_usage_requests RESTRICT;

-- 3. Drop singleton lease table (Level 1: Instance Lease)
-- Cleanly removes singleton table and owned constraints (chk_1 through chk_6)
DROP TABLE IF EXISTS ai_admission_instance_lease RESTRICT;
