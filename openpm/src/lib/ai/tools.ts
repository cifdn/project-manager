import {
  SchemaType,
  FunctionCallingMode,
  type FunctionDeclarationsTool,
  type Tool,
  type ToolConfig,
} from "@google/generative-ai";
import { fetchRecentTasks } from "@/lib/notion/client";
import { getCalendarContext } from "@/lib/google/calendar";
import { createAdminClient } from "@/lib/supabase/client";
import type { TraceStep } from "@/types";

// Re-export for agent use
export type { TraceStep };

// ─── Tool implementations ──────────────────────────────────────────────────

export async function toolSearchRecentTasks(
  query: string
): Promise<{ tasks: { id: string; title: string; project: string | null; status: string }[] }> {
  const tasks = await fetchRecentTasks();
  const lower = query.toLowerCase();
  const matched = tasks.filter(
    (t) =>
      t.title.toLowerCase().includes(lower) ||
      (t.project ?? "").toLowerCase().includes(lower)
  );
  const results = (matched.length > 0 ? matched : tasks).slice(0, 25);
  return {
    tasks: results.map((t) => ({
      id: t.id,
      title: t.title,
      project: t.project,
      status: t.status,
    })),
  };
}

export async function toolGetProjectStatus(projectName: string): Promise<{
  found: boolean;
  status?: string;
  open_task_count?: number;
  high_urgency_count?: number;
  summary?: string | null;
}> {
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("projects")
    .select("status, open_task_count, high_urgency_count, summary")
    .eq("name", projectName)
    .single();
  if (!data) return { found: false };
  return { found: true, ...data };
}

export async function toolGetCalendarContext(): Promise<{ context: string }> {
  try {
    const ctx = await getCalendarContext();
    return { context: ctx || "No upcoming events" };
  } catch (err) {
    console.warn("[toolGetCalendarContext] failed:", err);
    return { context: "Calendar unavailable" };
  }
}

// ─── Terminal action arg types ─────────────────────────────────────────────

export interface CreateSuggestionArgs {
  title: string;
  description: string;
  project?: string | null;
  urgency: "high" | "medium" | "low";
  due_date?: string | null;
  notion_draft?: string | null;
  email_draft?: string | null;
  confidence: number;
  reasoning: string;
}

export interface SkipEventArgs {
  reason: string;
}

export interface FinalizeAnalysisArgs {
  summary: string;
  health: "on-track" | "at-risk" | "blocked" | "unknown";
  reasoning: string;
}

// ─── Function declarations for event-processing agent ─────────────────────

export const EVENT_AGENT_TOOLS: Tool[] = [
  {
    functionDeclarations: [
      {
        name: "search_recent_tasks",
        description:
          "Search existing Notion tasks to check for potential duplicates. " +
          "Always call this before creating a suggestion.",
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            query: {
              type: SchemaType.STRING,
              description: "Short description of the task or topic to search for",
            },
          },
          required: ["query"],
        },
      },
      {
        name: "get_project_status",
        description:
          "Look up the current cached status and open task count for a project.",
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            project_name: {
              type: SchemaType.STRING,
              description: "The exact project name to look up",
            },
          },
          required: ["project_name"],
        },
      },
      {
        name: "get_calendar_context",
        description:
          "Retrieve the user's upcoming 7-day calendar to check for related meetings or deadlines.",
      },
      {
        name: "create_suggestion",
        description:
          "Record a new actionable task suggestion. Call this once you have gathered " +
          "enough context and confirmed this is a genuine action item and NOT a duplicate.",
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            title: {
              type: SchemaType.STRING,
              description: "Short actionable task title (imperative verb, < 80 chars)",
            },
            description: {
              type: SchemaType.STRING,
              description: "1-3 sentence description of what needs to be done and why",
            },
            project: {
              type: SchemaType.STRING,
              description: "Project name this task belongs to",
            },
            urgency: {
              type: SchemaType.STRING,
              description: "'high', 'medium', or 'low'",
            },
            due_date: {
              type: SchemaType.STRING,
              description: "YYYY-MM-DD due date if applicable",
            },
            notion_draft: {
              type: SchemaType.STRING,
              description:
                "Brief comment to post to a related Notion page (< 150 words), or omit",
            },
            email_draft: {
              type: SchemaType.STRING,
              description: "Email reply draft for Gmail events only, or omit",
            },
            confidence: {
              type: SchemaType.NUMBER,
              description: "Confidence this is a genuine action item, 0.0 to 1.0",
            },
            reasoning: {
              type: SchemaType.STRING,
              description:
                "Brief explanation of why this is actionable and how you classified it",
            },
          },
          required: ["title", "description", "urgency", "confidence", "reasoning"],
        },
      },
      {
        name: "skip_event",
        description:
          "Mark the event as not actionable — background noise. " +
          "Call this when the event should NOT produce a new task.",
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            reason: {
              type: SchemaType.STRING,
              description: "Brief explanation of why this event is not actionable",
            },
          },
          required: ["reason"],
        },
      },
    ],
  } satisfies FunctionDeclarationsTool,
];

// ─── Function declarations for project analysis agent ─────────────────────

export const ANALYSIS_AGENT_TOOLS: Tool[] = [
  {
    functionDeclarations: [
      {
        name: "finalize_analysis",
        description:
          "Record the final project status analysis. Always call this tool to complete your analysis.",
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            summary: {
              type: SchemaType.STRING,
              description:
                "2-4 sentence project status summary covering in-progress work, " +
                "recently completed items, and any blockers or next steps (< 150 words)",
            },
            health: {
              type: SchemaType.STRING,
              description: "'on-track', 'at-risk', 'blocked', or 'unknown'",
            },
            reasoning: {
              type: SchemaType.STRING,
              description: "One sentence explaining why you assigned this health status",
            },
          },
          required: ["summary", "health", "reasoning"],
        },
      },
    ],
  } satisfies FunctionDeclarationsTool,
];

// ─── Tool configs ──────────────────────────────────────────────────────────

/** Force the model to call one of the terminal event tools. */
export const TERMINAL_EVENT_TOOL_CONFIG: ToolConfig = {
  functionCallingConfig: {
    mode: FunctionCallingMode.ANY,
    allowedFunctionNames: ["create_suggestion", "skip_event"],
  },
};

/** Force the model to call finalize_analysis. */
export const FORCED_ANALYSIS_TOOL_CONFIG: ToolConfig = {
  functionCallingConfig: {
    mode: FunctionCallingMode.ANY,
    allowedFunctionNames: ["finalize_analysis"],
  },
};

// ─── Unified tool executor ─────────────────────────────────────────────────

export async function executeInfoTool(
  name: string,
  args: Record<string, unknown>
): Promise<unknown> {
  switch (name) {
    case "search_recent_tasks":
      return toolSearchRecentTasks(args.query as string);
    case "get_project_status":
      return toolGetProjectStatus(args.project_name as string);
    case "get_calendar_context":
      return toolGetCalendarContext();
    default:
      return { error: `Unknown tool: ${name}` };
  }
}
