-- ============================================================
-- Migration: user_bible_preferences
-- Description: Stores the user's selected Bible version (ID only).
--              Does NOT store any Bible content or Scripture text.
--              Per API.Bible ToS, content is fetched live or cached
--              server-side, never permanently copied into our DB.
-- ============================================================

CREATE TABLE IF NOT EXISTS user_bible_preferences (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    bible_id   TEXT        NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT user_bible_preferences_user_id_unique UNIQUE (user_id)
);

-- ── Index ────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_user_bible_preferences_user_id
    ON user_bible_preferences(user_id);

-- ── Auto-update updated_at ────────────────────────────────────
CREATE OR REPLACE FUNCTION update_bible_preference_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_user_bible_preferences_updated_at
    ON user_bible_preferences;

CREATE TRIGGER trg_user_bible_preferences_updated_at
    BEFORE UPDATE ON user_bible_preferences
    FOR EACH ROW EXECUTE FUNCTION update_bible_preference_updated_at();

-- ── Enable Row Level Security ─────────────────────────────────
ALTER TABLE user_bible_preferences ENABLE ROW LEVEL SECURITY;

-- ── RLS Policies ─────────────────────────────────────────────
-- Users can only SELECT, INSERT, and UPDATE their OWN preference.
-- No user can read or modify another user's Bible preference.

-- SELECT: own row only
CREATE POLICY "Users can read own bible preference"
    ON user_bible_preferences
    FOR SELECT
    USING (auth.uid() = user_id);

-- INSERT: own row only
CREATE POLICY "Users can insert own bible preference"
    ON user_bible_preferences
    FOR INSERT
    WITH CHECK (auth.uid() = user_id);

-- UPDATE: own row only
CREATE POLICY "Users can update own bible preference"
    ON user_bible_preferences
    FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- DELETE: own row only (allow user to clear their preference)
CREATE POLICY "Users can delete own bible preference"
    ON user_bible_preferences
    FOR DELETE
    USING (auth.uid() = user_id);

-- ── Grant ─────────────────────────────────────────────────────
GRANT SELECT, INSERT, UPDATE, DELETE ON user_bible_preferences TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE user_bible_preferences_id_seq TO authenticated;
