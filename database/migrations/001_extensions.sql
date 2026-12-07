-- ============================================================
-- 001_extensions.sql
-- Enable required PostgreSQL extensions
-- Run this FIRST in Supabase SQL editor
-- ============================================================

-- UUID generation (Supabase may already have this)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Cryptographic functions (for secure code generation)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Full-text search (used later for member/song search)
CREATE EXTENSION IF NOT EXISTS "unaccent";
