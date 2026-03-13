"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import type { TaskSuggestion, TraceStep, EventSource } from "@/types";

const SOURCE_COLORS: Record<EventSource, string> = {
  gmail: "bg-red-100 text-red-700",
  slack: "bg-purple-100 text-purple-700",
  github: "bg-gray-100 text-gray-700",
  calendar: "bg-blue-100 text-blue-700",
};

const TOOL_COLORS: Record<string, string> = {
  search_recent_tasks: "bg-yellow-50 border-yellow-300 text-yellow-800",
  get_project_status: "bg-blue-50 border-blue-300 text-blue-800",
  get_calendar_context: "bg-sky-50 border-sky-300 text-sky-800",
  create_suggestion: "bg-green-50 border-green-300 text-green-800",
  skip_event: "bg-zinc-50 border-zinc-300 text-zinc-600",
  finalize_analysis: "bg-indigo-50 border-indigo-300 text-indigo-800",
};

function toolColor(tool: string): string {
  return TOOL_COLORS[tool] ?? "bg-gray-50 border-gray-300 text-gray-700";
}

function ConfidenceBar({ value }: { value: number | null }) {
  if (value === null) return <span className="text-gray-400 text-xs">—</span>;
  const pct = Math.round(value * 100);
  const color = pct >= 70 ? "bg-green-500" : pct >= 40 ? "bg-yellow-400" : "bg-red-400";
  return (
    <div className="flex items-center gap-2">
      <div className="w-24 h-1.5 bg-gray-200 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-gray-500">{pct}%</span>
    </div>
  );
}

function TraceStep({ step, index }: { step: TraceStep; index: number }) {
  const [open, setOpen] = useState(false);
  const colorClass = toolColor(step.tool);
  const time = new Date(step.timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  return (
    <div className="flex gap-3">
      {/* Timeline spine */}
      <div className="flex flex-col items-center">
        <div className="w-6 h-6 rounded-full bg-white border-2 border-gray-300 flex items-center justify-center text-xs font-mono text-gray-500 shrink-0">
          {index + 1}
        </div>
        <div className="flex-1 w-px bg-gray-200 mt-1" />
      </div>

      {/* Step card */}
      <div className={`mb-3 flex-1 border rounded-md text-sm ${colorClass}`}>
        <button
          className="w-full flex items-center justify-between px-3 py-2 text-left gap-2"
          onClick={() => setOpen((v) => !v)}
        >
          <span className="font-medium font-mono">{step.tool}</span>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs opacity-60">{time}</span>
            <span className="text-xs opacity-50">{open ? "▲" : "▼"}</span>
          </div>
        </button>

        {open && (
          <div className="border-t border-current border-opacity-20 px-3 py-2 space-y-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide opacity-50 mb-1">Input</p>
              <pre className="text-xs whitespace-pre-wrap break-all bg-white bg-opacity-60 rounded p-2 max-h-48 overflow-auto">
                {JSON.stringify(step.input, null, 2)}
              </pre>
            </div>
            {step.output !== null && step.output !== undefined && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide opacity-50 mb-1">Output</p>
                <pre className="text-xs whitespace-pre-wrap break-all bg-white bg-opacity-60 rounded p-2 max-h-64 overflow-auto">
                  {JSON.stringify(step.output, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SuggestionDebugCard({ s }: { s: TaskSuggestion }) {
  const [open, setOpen] = useState(false);
  const trace = s.reasoning_trace ?? [];
  const terminal = trace.at(-1);
  const isAction = s.status !== "dismissed" && terminal?.tool === "create_suggestion";

  return (
    <div className="border border-gray-200 rounded-lg bg-white overflow-hidden">
      {/* Header row */}
      <button
        className="w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-gray-50 transition-colors"
        onClick={() => setOpen((v) => !v)}
      >
        {/* Source badge */}
        <span
          className={`inline-block mt-0.5 px-2 py-0.5 rounded text-xs font-semibold uppercase shrink-0 ${
            SOURCE_COLORS[s.source] ?? "bg-gray-100 text-gray-600"
          }`}
        >
          {s.source}
        </span>

        {/* Title / description */}
        <div className="flex-1 min-w-0">
          <p className="font-medium text-gray-900 text-sm truncate">
            {s.title || <span className="italic text-gray-400">skip — no task created</span>}
          </p>
          {s.description && (
            <p className="text-xs text-gray-500 truncate mt-0.5">{s.description}</p>
          )}
        </div>

        {/* Meta */}
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span
            className={`text-xs font-medium px-2 py-0.5 rounded ${
              isAction
                ? "bg-green-100 text-green-700"
                : "bg-zinc-100 text-zinc-500"
            }`}
          >
            {isAction ? "action" : "skipped"}
          </span>
          <ConfidenceBar value={s.confidence} />
          <span className="text-xs text-gray-400">
            {trace.length} step{trace.length !== 1 ? "s" : ""}
          </span>
        </div>

        <span className="text-gray-400 text-xs mt-1 ml-1">{open ? "▲" : "▼"}</span>
      </button>

      {/* Trace timeline */}
      {open && (
        <div className="border-t border-gray-100 px-4 pt-4 pb-2 bg-gray-50">
          {trace.length === 0 ? (
            <p className="text-sm text-gray-400 italic">No trace recorded for this suggestion.</p>
          ) : (
            <div>
              {trace.map((step, i) => (
                <TraceStep key={i} step={step} index={i} />
              ))}
            </div>
          )}

          {/* Extra fields */}
          <div className="flex flex-wrap gap-4 text-xs text-gray-500 pt-1 pb-2">
            {s.project && (
              <span>
                <span className="font-semibold text-gray-700">Project:</span> {s.project}
              </span>
            )}
            {s.urgency && (
              <span>
                <span className="font-semibold text-gray-700">Urgency:</span> {s.urgency}
              </span>
            )}
            {s.due_date && (
              <span>
                <span className="font-semibold text-gray-700">Due:</span> {s.due_date}
              </span>
            )}
            <span>
              <span className="font-semibold text-gray-700">Status:</span> {s.status}
            </span>
            <span className="text-gray-400">
              {new Date(s.created_at).toLocaleString()}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export function AgentDebugView() {
  const [suggestions, setSuggestions] = useState<TaskSuggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [sourceFilter, setSourceFilter] = useState<EventSource | "all">("all");

  useEffect(() => {
    supabase
      .from("suggestions")
      .select("*")
      .not("reasoning_trace", "is", null)
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data }) => {
        if (data) setSuggestions(data as TaskSuggestion[]);
        setLoading(false);
      });
  }, []);

  const displayed =
    sourceFilter === "all"
      ? suggestions
      : suggestions.filter((s) => s.source === sourceFilter);

  const sources = Array.from(new Set(suggestions.map((s) => s.source)));

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-gray-500 font-medium">Source:</span>
        {(["all", ...sources] as (EventSource | "all")[]).map((s) => (
          <button
            key={s}
            onClick={() => setSourceFilter(s)}
            className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
              sourceFilter === s
                ? "bg-indigo-600 text-white"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {s}
          </button>
        ))}
        <span className="ml-auto text-xs text-gray-400">
          {displayed.length} suggestion{displayed.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* List */}
      {loading ? (
        <p className="text-sm text-gray-400 py-6 text-center">Loading…</p>
      ) : displayed.length === 0 ? (
        <p className="text-sm text-gray-400 py-6 text-center">
          No suggestions with a reasoning trace found.
        </p>
      ) : (
        <div className="space-y-2">
          {displayed.map((s) => (
            <SuggestionDebugCard key={s.id} s={s} />
          ))}
        </div>
      )}
    </div>
  );
}
