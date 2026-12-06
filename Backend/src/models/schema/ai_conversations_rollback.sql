-- Migration Rollback: Evolexa Career Strategist Conversation & Message Persistence Subsystem
-- Milestone: Phase 1.11 - Unit 1: Conversation Schema & Persistence Model Foundation
-- File: Backend/src/models/schema/ai_conversations_rollback.sql
--
-- Safety Invariant: Drops conversation tables in strict reverse foreign-key order using RESTRICT.
-- Never uses CASCADE, guaranteeing unrelated tables (users, jobs, ai_usage_requests, etc.) are untouched.

-- 1. Drop child messages table first (releases FK to ai_conversations and users)
DROP TABLE IF EXISTS ai_conversation_messages RESTRICT;

-- 2. Drop parent conversations table second
DROP TABLE IF EXISTS ai_conversations RESTRICT;
