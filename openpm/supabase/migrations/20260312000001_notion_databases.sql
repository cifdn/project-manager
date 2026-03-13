-- notion_databases: stores all Notion database IDs registered via the Settings UI.
-- db_type = 'tasks'    → databases where new tasks are created
-- db_type = 'projects' → read-only project list databases (displayed in Notion test page)
CREATE TABLE IF NOT EXISTS notion_databases (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  database_id  TEXT        UNIQUE NOT NULL,
  name         TEXT        NOT NULL,
  db_type      TEXT        NOT NULL CHECK (db_type IN ('tasks', 'projects')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS notion_databases_db_type_idx ON notion_databases (db_type);
