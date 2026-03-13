-- OpenPM Database Schema
-- Run this in your Supabase SQL editor

-- Events table: raw inbound events from all sources
CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL CHECK (source IN ('slack', 'github', 'gmail', 'calendar')),
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}',
  raw TEXT NOT NULL DEFAULT '',
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS events_source_idx ON events (source);
CREATE INDEX IF NOT EXISTS events_processed_idx ON events (processed);
CREATE INDEX IF NOT EXISTS events_received_at_idx ON events (received_at DESC);

-- Suggestions table: AI-generated task suggestions
CREATE TABLE IF NOT EXISTS suggestions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID REFERENCES events(id) ON DELETE SET NULL,
  source TEXT NOT NULL CHECK (source IN ('slack', 'github', 'gmail', 'calendar')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'dismissed')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  project TEXT,
  urgency TEXT NOT NULL DEFAULT 'medium' CHECK (urgency IN ('high', 'medium', 'low')),
  due_date DATE,
  notion_page_id TEXT,
  notion_draft TEXT,
  email_draft TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS suggestions_status_idx ON suggestions (status);
CREATE INDEX IF NOT EXISTS suggestions_urgency_idx ON suggestions (urgency);
CREATE INDEX IF NOT EXISTS suggestions_project_idx ON suggestions (project);
CREATE INDEX IF NOT EXISTS suggestions_created_at_idx ON suggestions (created_at DESC);

-- Automatically update updated_at
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER suggestions_updated_at
  BEFORE UPDATE ON suggestions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Webhook channels for Gmail and Calendar auto-renewal
CREATE TABLE IF NOT EXISTS webhook_channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL CHECK (source IN ('gmail', 'calendar')),
  channel_id TEXT NOT NULL UNIQUE,
  resource_id TEXT NOT NULL,
  expiration TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS webhook_channels_source_idx ON webhook_channels (source);
CREATE INDEX IF NOT EXISTS webhook_channels_expiration_idx ON webhook_channels (expiration);

-- Projects table: cached summaries of each Notion project database
-- Acts as the authoritative mapping from project name → Notion database ID,
-- replacing the NOTION_PROJECT_DATABASE_MAP env var.
-- Stats (open_task_count, high_urgency_count) are derived from the suggestions
-- table and refreshed incrementally whenever a suggestion is approved.
CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  notion_database_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  open_task_count INT NOT NULL DEFAULT 0,
  high_urgency_count INT NOT NULL DEFAULT 0,
  last_task_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS projects_name_idx ON projects (name);
CREATE INDEX IF NOT EXISTS projects_status_idx ON projects (status);

CREATE TRIGGER projects_updated_at
  BEFORE UPDATE ON projects
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- notion_databases: Notion database IDs registered via the Settings UI.
-- db_type = 'tasks'    → databases where new tasks are created
-- db_type = 'projects' → read-only project list databases
CREATE TABLE IF NOT EXISTS notion_databases (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  database_id  TEXT        UNIQUE NOT NULL,
  name         TEXT        NOT NULL,
  db_type      TEXT        NOT NULL CHECK (db_type IN ('tasks', 'projects')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS notion_databases_db_type_idx ON notion_databases (db_type);

-- Enable Realtime on suggestions and events
ALTER PUBLICATION supabase_realtime ADD TABLE suggestions;
ALTER PUBLICATION supabase_realtime ADD TABLE events;

-- ---------------------------------------------------------------------------
-- Supabase Database Webhook — set this up in the Supabase dashboard:
-- ---------------------------------------------------------------------------
-- Table:   events
-- Events:  INSERT
-- Method:  POST
-- URL:     https://<your-domain>/api/process
-- Headers: x-api-key: <PROCESS_API_KEY>
-- ---------------------------------------------------------------------------
