import { processEventWithAgent, analyzeProjectWithAgent } from "@/lib/ai/agent";
import type { IncomingEvent, NotionTask, TraceStep } from "@/types";

export interface GeminiSuggestion {
  is_action_item: boolean;
  title: string;
  description: string;
  project: string | null;
  urgency: "high" | "medium" | "low";
  due_date: string | null;
  notion_draft: string | null;
  email_draft: string | null;
  duplicate_of: string | null;
  /** Agent reasoning trace — present on all results from the new agent pipeline. */
  trace: TraceStep[];
  /** 0–1 confidence score produced by the agent. */
  confidence: number | null;
}

export interface ProjectAnalysis {
  summary: string;
  health: "on-track" | "at-risk" | "blocked" | "unknown";
}

/**
 * Analyse a Notion project and produce a summary + health indicator.
 * Delegates to the agentic pipeline in src/lib/ai/agent.ts.
 */
export async function analyzeProject(
  projectName: string,
  pageMarkdown: string,
  tasks: { title: string; status: string; due_date: string | null }[]
): Promise<ProjectAnalysis> {
  const result = await analyzeProjectWithAgent(projectName, pageMarkdown, tasks);
  console.log(`[analyzeProject] agent result for "${projectName}":`, result.health, result.reasoning);
  return { summary: result.summary, health: result.health };
}

/**
 * Process an incoming event and decide whether it is actionable.
 * Delegates to the agentic multi-turn pipeline in src/lib/ai/agent.ts.
 *
 * The `existingTasks` and `calendarContext` parameters are kept for backward
 * compatibility but are no longer used — the agent fetches context itself via tools.
 */
export async function processEvent(
  event: IncomingEvent,
  _existingTasks?: NotionTask[],
  _calendarContext?: string
): Promise<GeminiSuggestion> {
  const result = await processEventWithAgent(event);
  return {
    is_action_item: result.is_action_item,
    title: result.title ?? "",
    description: result.description ?? result.reasoning ?? "",
    project: result.project ?? null,
    urgency: result.urgency ?? "medium",
    due_date: result.due_date ?? null,
    notion_draft: result.notion_draft ?? null,
    email_draft: result.email_draft ?? null,
    duplicate_of: null,
    trace: result.trace,
    confidence: result.confidence ?? null,
  };
}
