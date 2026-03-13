-- Add AI-generated summary fields to the projects table
ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS summary TEXT,
  ADD COLUMN IF NOT EXISTS summary_updated_at TIMESTAMPTZ;
