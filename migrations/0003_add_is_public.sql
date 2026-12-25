-- Add Explore visibility flag to khatms (0003_add_is_public.sql)
ALTER TABLE khatms ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_khatms_public ON khatms(is_public, status, created_at DESC);
