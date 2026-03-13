"use client";

import { useState } from "react";
import type { TaskSuggestion } from "@/types";
import { UrgencyBadge, SourceBadge, Button } from "@/components/ui/badges";

interface SuggestionCardProps {
  suggestion: TaskSuggestion;
  onApprove: (id: string, overrides: Partial<TaskSuggestion>) => Promise<void>;
  onDismiss: (id: string) => Promise<void>;
}

export function SuggestionCard({
  suggestion,
  onApprove,
  onDismiss,
}: SuggestionCardProps) {
  const [editing, setEditing] = useState(false);
  const [showNotionDraft, setShowNotionDraft] = useState(false);
  const [showEmailDraft, setShowEmailDraft] = useState(false);
  const [showTrace, setShowTrace] = useState(false);
  const [loading, setLoading] = useState<"approve" | "dismiss" | null>(null);

  const [title, setTitle] = useState(suggestion.title);
  const [description, setDescription] = useState(suggestion.description);
  const [urgency, setUrgency] = useState(suggestion.urgency);
  const [project, setProject] = useState(suggestion.project ?? "");
  const [dueDate, setDueDate] = useState(suggestion.due_date ?? "");

  async function handleApprove() {
    setLoading("approve");
    try {
      await onApprove(suggestion.id, {
        title,
        description,
        urgency,
        project: project || null,
        due_date: dueDate || null,
      });
    } finally {
      setLoading(null);
    }
  }

  async function handleDismiss() {
    setLoading("dismiss");
    try {
      await onDismiss(suggestion.id);
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-4 space-y-3">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap gap-1.5 items-center">
          <SourceBadge source={suggestion.source} />
          <UrgencyBadge urgency={suggestion.urgency} />
          {suggestion.project && (
            <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded">
              {suggestion.project}
            </span>
          )}
          {suggestion.confidence != null && (
            <span
              title={`Agent confidence: ${Math.round(suggestion.confidence * 100)}%`}
              className={`text-xs font-medium px-1.5 py-0.5 rounded ${
                suggestion.confidence >= 0.8
                  ? "bg-green-50 text-green-700"
                  : suggestion.confidence >= 0.5
                  ? "bg-yellow-50 text-yellow-700"
                  : "bg-red-50 text-red-600"
              }`}
            >
              {Math.round(suggestion.confidence * 100)}%
            </span>
          )}
        </div>
        <span className="text-xs text-gray-400 whitespace-nowrap">
          {new Date(suggestion.created_at).toLocaleTimeString()}
        </span>
      </div>

      {/* Title */}
      {editing ? (
        <input
          className="w-full text-sm font-semibold border border-gray-300 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-indigo-400"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      ) : (
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
      )}

      {/* Description */}
      {editing ? (
        <textarea
          className="w-full text-xs text-gray-600 border border-gray-300 rounded px-2 py-1 h-20 resize-none focus:outline-none focus:ring-2 focus:ring-indigo-400"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      ) : (
        suggestion.description && (
          <p className="text-xs text-gray-600 leading-relaxed">{description}</p>
        )
      )}

      {/* Editable fields */}
      {editing && (
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="text-xs text-gray-500 block mb-0.5">Urgency</label>
            <select
              className="w-full text-xs border border-gray-300 rounded px-2 py-1"
              value={urgency}
              onChange={(e) =>
                setUrgency(e.target.value as TaskSuggestion["urgency"])
              }
            >
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-0.5">Project</label>
            <input
              className="w-full text-xs border border-gray-300 rounded px-2 py-1"
              value={project}
              onChange={(e) => setProject(e.target.value)}
              placeholder="Unclassified"
            />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-0.5">Due date</label>
            <input
              type="date"
              className="w-full text-xs border border-gray-300 rounded px-2 py-1"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Draft previews */}
      {suggestion.notion_draft && showNotionDraft && (
        <div className="bg-amber-50 border border-amber-200 rounded p-2 text-xs text-gray-700">
          <p className="font-semibold text-amber-700 mb-1">Notion draft</p>
          <p className="whitespace-pre-wrap">{suggestion.notion_draft}</p>
        </div>
      )}
      {suggestion.email_draft && showEmailDraft && (
        <div className="bg-blue-50 border border-blue-200 rounded p-2 text-xs text-gray-700">
          <p className="font-semibold text-blue-700 mb-1">Email draft</p>
          <p className="whitespace-pre-wrap">{suggestion.email_draft}</p>
        </div>
      )}

      {/* Agent reasoning trace */}
      {suggestion.reasoning_trace && suggestion.reasoning_trace.length > 0 && showTrace && (
        <div className="bg-gray-50 border border-gray-200 rounded p-2 space-y-1.5">
          <p className="text-xs font-semibold text-gray-600 mb-1">Agent reasoning trace</p>
          {suggestion.reasoning_trace.map((step, i) => (
            <div key={i} className="text-xs">
              <span className="font-mono bg-gray-200 text-gray-700 px-1 py-0.5 rounded mr-1">
                {step.tool}
              </span>
              {step.tool === "create_suggestion" || step.tool === "skip_event" || step.tool === "finalize_analysis" ? (
                <span className="text-gray-500 italic">
                  {step.tool === "skip_event"
                    ? (step.input.reason as string)
                    : `→ ${(step.input.reasoning ?? step.input.summary ?? "") as string}`.slice(0, 120)}
                </span>
              ) : (
                <span className="text-gray-500">
                  {JSON.stringify(step.input).slice(0, 80)}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-2 flex-wrap pt-1">
        <Button
          onClick={handleApprove}
          variant="primary"
          disabled={loading !== null}
        >
          {loading === "approve" ? "Approving…" : "Approve"}
        </Button>

        {!editing && (
          <Button onClick={() => setEditing(true)} variant="secondary">
            Edit &amp; approve
          </Button>
        )}
        {editing && (
          <>
            <Button onClick={handleApprove} variant="secondary" disabled={loading !== null}>
              {loading === "approve" ? "Saving…" : "Save &amp; approve"}
            </Button>
            <Button onClick={() => setEditing(false)} variant="ghost">
              Cancel
            </Button>
          </>
        )}

        {suggestion.notion_draft && (
          <Button
            onClick={() => setShowNotionDraft((v) => !v)}
            variant="ghost"
          >
            {showNotionDraft ? "Hide" : "Notion draft"}
          </Button>
        )}

        {suggestion.email_draft && (
          <Button
            onClick={() => setShowEmailDraft((v) => !v)}
            variant="ghost"
          >
            {showEmailDraft ? "Hide" : "Email draft"}
          </Button>
        )}

        {suggestion.reasoning_trace && suggestion.reasoning_trace.length > 0 && (
          <Button
            onClick={() => setShowTrace((v) => !v)}
            variant="ghost"
          >
            {showTrace ? "Hide" : "Reasoning"}
          </Button>
        )}

        <Button
          onClick={handleDismiss}
          variant="ghost"
          disabled={loading !== null}
          className="ml-auto text-gray-400 hover:text-red-500"
        >
          {loading === "dismiss" ? "Dismissing…" : "Dismiss"}
        </Button>
      </div>
    </div>
  );
}
