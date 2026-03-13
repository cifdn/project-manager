import {
  GoogleGenerativeAI,
  type Content,
  type Part,
} from "@google/generative-ai";
import type { IncomingEvent, TraceStep } from "@/types";
import {
  EVENT_AGENT_TOOLS,
  ANALYSIS_AGENT_TOOLS,
  TERMINAL_EVENT_TOOL_CONFIG,
  FORCED_ANALYSIS_TOOL_CONFIG,
  executeInfoTool,
  type CreateSuggestionArgs,
  type FinalizeAnalysisArgs,
} from "./tools";

// ─── Result types ──────────────────────────────────────────────────────────

export interface AgentEventResult {
  is_action_item: boolean;
  title?: string;
  description?: string;
  project?: string | null;
  urgency?: "high" | "medium" | "low";
  due_date?: string | null;
  notion_draft?: string | null;
  email_draft?: string | null;
  confidence?: number;
  reasoning?: string;
  trace: TraceStep[];
}

export interface AgentAnalysisResult {
  summary: string;
  health: "on-track" | "at-risk" | "blocked" | "unknown";
  reasoning: string;
  trace: TraceStep[];
}

// ─── System prompts ───────────────────────────────────────────────────────

const EVENT_SYSTEM_PROMPT = `You are OpenPM, an AI project manager assistant.

Your job: analyse an incoming event from Slack, GitHub, Gmail, or Google Calendar
and decide whether it warrants a new task in Notion, or is just background noise.

Guidelines:
- Flag as action items: direct messages requiring a response, issues/PRs assigned to
  the user, emails expecting a reply, meeting invites needing acceptance, blockers in threads.
- Suppress: bot comments, FYI announcements, automated CI notifications, calendar events
  the user is merely attending (not organising), mass mailing list threads with no direct ask.
- Urgency: high = blocks today / 24-hour deadline; medium = this week; low = informational / long-horizon.

Workflow:
1. Always call search_recent_tasks first to check for duplicates.
2. If the event seems to belong to a known project, optionally call get_project_status.
3. If deadlines or meeting overlap are relevant, optionally call get_calendar_context.
4. End ALWAYS by calling exactly one of: create_suggestion OR skip_event.`;

const ANALYSIS_SYSTEM_PROMPT = `You are OpenPM, an AI project manager assistant.

Your job: produce a concise project status summary and a health indicator based on
the Notion page content and task list you are given.

Rules:
- Be factual. Do not invent details.
- If the task list is empty, base your summary on the page content and note the absence of tracked tasks.
- Keep the summary under 150 words.
- Health values: on-track | at-risk | blocked | unknown.
- Always call finalize_analysis to complete your response.`;

// ─── Model factory ─────────────────────────────────────────────────────────

function buildModel(systemInstruction: string) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  return new GoogleGenerativeAI(apiKey).getGenerativeModel({
    model: "gemini-3-flash-preview",
    systemInstruction,
  });
}

// ─── processEventWithAgent ─────────────────────────────────────────────────

/**
 * Multi-turn agent that analyses a single incoming event, may call info tools
 * (search_recent_tasks, get_project_status, get_calendar_context) any number
 * of times (up to MAX_INFO_TURNS), then MUST call either create_suggestion or
 * skip_event as its terminal action.
 */
export async function processEventWithAgent(
  event: IncomingEvent
): Promise<AgentEventResult> {
  const model = buildModel(EVENT_SYSTEM_PROMPT);
  const trace: TraceStep[] = [];

  // Alternating-role conversation history (user / model turns).
  const history: Content[] = [
    { role: "user", parts: [{ text: buildEventPrompt(event) }] },
  ];

  const MAX_INFO_TURNS = 5;

  for (let turn = 0; turn < MAX_INFO_TURNS; turn++) {
    const resp = await model.generateContent({
      contents: history,
      tools: EVENT_AGENT_TOOLS,
    });

    // Push the model's response into history to maintain context.
    const modelContent = resp.response.candidates?.[0]?.content;
    if (modelContent) history.push(modelContent);

    const calls = resp.response.functionCalls();

    if (!calls?.length) {
      // Model produced text without a tool call — exit loop, force terminal below.
      break;
    }

    // Check for a terminal tool call first.
    const terminal = calls.find(
      (c) => c.name === "create_suggestion" || c.name === "skip_event"
    );
    if (terminal) {
      const terminalArgs = (terminal.args ?? {}) as Record<string, unknown>;
      trace.push({
        tool: terminal.name,
        input: terminalArgs,
        output: null,
        timestamp: new Date().toISOString(),
      });
      return buildEventResult(terminal.name, terminalArgs, trace);
    }

    // Execute all info tool calls in parallel and push responses as a user turn.
    const responseParts: Part[] = await Promise.all(
      calls.map(async (fc) => {
        const args = (fc.args ?? {}) as Record<string, unknown>;
        const toolResult = await executeInfoTool(fc.name, args);
        trace.push({
          tool: fc.name,
          input: args,
          output: toolResult,
          timestamp: new Date().toISOString(),
        });
        return {
          functionResponse: { name: fc.name, response: { result: toolResult } },
        } as Part;
      })
    );

    history.push({ role: "user", parts: responseParts });
  }

  // The agent did not voluntarily call a terminal tool — force one.
  // History ends with either a model text turn or a user function-response turn,
  // both of which are valid lead-ins for a forced model response.
  const forcedResp = await model.generateContent({
    contents: history,
    tools: EVENT_AGENT_TOOLS,
    toolConfig: TERMINAL_EVENT_TOOL_CONFIG,
  });

  const forcedCalls = forcedResp.response.functionCalls();
  if (forcedCalls?.length) {
    const fc = forcedCalls[0];
    const fcArgs = (fc.args ?? {}) as Record<string, unknown>;
    trace.push({
      tool: fc.name,
      input: fcArgs,
      output: null,
      timestamp: new Date().toISOString(),
    });
    return buildEventResult(fc.name, fcArgs, trace);
  }

  // Hard fallback — should be unreachable with ANY mode.
  return {
    is_action_item: false,
    reasoning: "Agent could not reach a decision",
    trace,
  };
}

// ─── analyzeProjectWithAgent ───────────────────────────────────────────────

/**
 * Single-shot agent that analyses a project's Notion page + tasks and produces
 * a summary + health indicator via the finalize_analysis tool.
 */
export async function analyzeProjectWithAgent(
  projectName: string,
  pageMarkdown: string,
  tasks: { title: string; status: string; due_date: string | null }[]
): Promise<AgentAnalysisResult> {
  const model = buildModel(ANALYSIS_SYSTEM_PROMPT);
  const trace: TraceStep[] = [];

  const today = new Date().toISOString().slice(0, 10);
  const taskLines = tasks
    .map(
      (t) =>
        `- [${t.status}] ${t.title}${t.due_date ? ` (due: ${t.due_date})` : ""}`
    )
    .join("\n");

  const userPrompt = `TODAY: ${today}
PROJECT: ${projectName}

PAGE CONTENT:
${pageMarkdown.trim() || "(no page content)"}

TASKS (ascending by due date — soonest at bottom):
${taskLines || "(no tasks)"}`;

  const resp = await model.generateContent({
    contents: [{ role: "user", parts: [{ text: userPrompt }] }],
    tools: ANALYSIS_AGENT_TOOLS,
    toolConfig: FORCED_ANALYSIS_TOOL_CONFIG,
  });

  const calls = resp.response.functionCalls();
  if (calls?.length) {
    const fc = calls[0];
    const args = (fc.args ?? {}) as FinalizeAnalysisArgs;
    trace.push({
      tool: fc.name,
      input: (fc.args ?? {}) as Record<string, unknown>,
      output: null,
      timestamp: new Date().toISOString(),
    });
    return {
      summary: args.summary ?? "Analysis unavailable.",
      health: args.health ?? "unknown",
      reasoning: args.reasoning ?? "",
      trace,
    };
  }

  return {
    summary: "Analysis unavailable.",
    health: "unknown",
    reasoning: "Agent failed to produce analysis",
    trace,
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────

function buildEventPrompt(event: IncomingEvent): string {
  return `EVENT SOURCE: ${event.source}
EVENT TYPE: ${event.event_type}
EVENT DATA:
${summariseEvent(event)}`;
}

function summariseEvent(event: IncomingEvent): string {
  const p = event.payload;

  switch (event.source) {
    case "slack": {
      const e = (p.event as Record<string, unknown>) ?? {};
      return [
        e.user ? `User: ${e.user}` : null,
        e.channel ? `Channel: ${e.channel}` : null,
        e.text ? `Message: ${e.text}` : null,
      ]
        .filter(Boolean)
        .join("\n");
    }
    case "github": {
      const issue = (p.issue ?? p.pull_request) as
        | Record<string, unknown>
        | undefined;
      const comment = p.comment as Record<string, unknown> | undefined;
      return [
        `Action: ${p.action}`,
        issue?.title ? `Title: ${issue.title}` : null,
        issue?.body ? `Body: ${String(issue.body).slice(0, 500)}` : null,
        comment?.body ? `Comment: ${String(comment.body).slice(0, 300)}` : null,
        issue?.html_url ? `URL: ${issue.html_url}` : null,
      ]
        .filter(Boolean)
        .join("\n");
    }
    case "gmail":
    case "calendar":
    default:
      return JSON.stringify(p, null, 2).slice(0, 1000);
  }
}

function buildEventResult(
  toolName: string,
  args: Record<string, unknown>,
  trace: TraceStep[]
): AgentEventResult {
  if (toolName === "skip_event") {
    return {
      is_action_item: false,
      reasoning: (args.reason as string) ?? "Not actionable",
      trace,
    };
  }

  // create_suggestion
  const a = args as unknown as CreateSuggestionArgs;
  return {
    is_action_item: true,
    title: a.title,
    description: a.description,
    project: a.project ?? null,
    urgency: (a.urgency as "high" | "medium" | "low") ?? "medium",
    due_date: a.due_date ?? null,
    notion_draft: a.notion_draft ?? null,
    email_draft: a.email_draft ?? null,
    confidence: typeof a.confidence === "number" ? a.confidence : 0.8,
    reasoning: a.reasoning ?? "",
    trace,
  };
}
