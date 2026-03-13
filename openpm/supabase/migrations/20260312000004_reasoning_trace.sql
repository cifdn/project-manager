-- Add agent reasoning trace and confidence score to suggestions.
-- Both columns are nullable so existing rows are unaffected.

ALTER TABLE suggestions
  ADD COLUMN IF NOT EXISTS reasoning_trace jsonb,
  ADD COLUMN IF NOT EXISTS confidence float;
