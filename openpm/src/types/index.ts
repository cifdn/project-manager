export type EventSource = "slack" | "github" | "gmail" | "calendar";

export type UrgencyLevel = "high" | "medium" | "low";

export type SuggestionStatus = "pending" | "approved" | "dismissed";

/** One step in the agent's reasoning trace — stored as JSONB in Supabase. */
export interface TraceStep {
  tool: string;
  input: Record<string, unknown>;
  output: unknown;
  timestamp: string;
}

export interface IncomingEvent {
  id: string;
  source: EventSource;
  event_type: string;
  payload: Record<string, unknown>;
  raw: string;
  received_at: string;
  processed: boolean;
}

export interface TaskSuggestion {
  id: string;
  event_id: string;
  source: EventSource;
  status: SuggestionStatus;
  title: string;
  description: string;
  project: string | null;
  urgency: UrgencyLevel;
  due_date: string | null;
  notion_page_id: string | null;
  notion_draft: string | null;
  email_draft: string | null;
  /** Agent reasoning trace stored as JSONB. Null for legacy suggestions. */
  reasoning_trace: TraceStep[] | null;
  /** 0–1 confidence score from the agent. Null for legacy suggestions. */
  confidence: number | null;
  created_at: string;
  updated_at: string;
}

export interface NotionTask {
  id: string;
  title: string;
  project: string | null;
  status: string;
  url: string;
}

export interface NotionProjectTask {
  id: string;
  title: string;
  status: string;
  url: string;
  due_date: string | null;
}

export interface NotionProject {
  id: string;
  name: string;
  status: string;
  url: string;
  database_id: string;
  category: string;
  tasks?: NotionProjectTask[];
}

export interface Project {
  id: string;
  name: string;
  notion_database_id: string;
  category: string | null;
  status: "active" | "paused" | "archived";
  open_task_count: number;
  high_urgency_count: number;
  last_task_at: string | null;
  summary: string | null;
  summary_updated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WebhookChannel {
  id: string;
  source: "gmail" | "calendar";
  channel_id: string;
  resource_id: string;
  expiration: string;
  created_at: string;
}
