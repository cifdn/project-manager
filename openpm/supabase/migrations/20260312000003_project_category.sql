-- Add category column to projects to track which Notion projects database each project belongs to
ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS category TEXT;

CREATE INDEX IF NOT EXISTS projects_category_idx ON projects (category);
