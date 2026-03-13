"use client";

import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/lib/supabase/client";
import type { TaskSuggestion, UrgencyLevel, EventSource } from "@/types";
import { SuggestionCard } from "@/components/review/SuggestionCard";

export function PendingQueue() {
  const [suggestions, setSuggestions] = useState<TaskSuggestion[]>([]);
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyLevel | "all">("all");
  const [sourceFilter, setSourceFilter] = useState<EventSource | "all">("all");
  const [sortBy, setSortBy] = useState<"urgency" | "created_at">("urgency");

  useEffect(() => {
    supabase
      .from("suggestions")
      .select("*")
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        if (data) setSuggestions(data as TaskSuggestion[]);
      });

    const channel = supabase
      .channel("pending-queue")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "suggestions",
          filter: "status=eq.pending",
        },
        () => {
          // Re-fetch on any change
          supabase
            .from("suggestions")
            .select("*")
            .eq("status", "pending")
            .order("created_at", { ascending: false })
            .then(({ data }) => {
              if (data) setSuggestions(data as TaskSuggestion[]);
            });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const handleApprove = useCallback(
    async (id: string, overrides: Partial<TaskSuggestion>) => {
      await fetch(`/api/suggest/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...overrides }),
      });
      setSuggestions((prev) => prev.filter((s) => s.id !== id));
    },
    []
  );

  const handleDismiss = useCallback(async (id: string) => {
    await fetch(`/api/suggest/dismiss`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    setSuggestions((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const URGENCY_ORDER: Record<UrgencyLevel, number> = {
    high: 0,
    medium: 1,
    low: 2,
  };

  const filtered = suggestions
    .filter((s) => urgencyFilter === "all" || s.urgency === urgencyFilter)
    .filter((s) => sourceFilter === "all" || s.source === sourceFilter)
    .sort((a, b) => {
      if (sortBy === "urgency") {
        return URGENCY_ORDER[a.urgency] - URGENCY_ORDER[b.urgency];
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <div className="flex items-center gap-1.5">
          <label className="text-xs text-gray-500">Urgency</label>
          <select
            className="border border-gray-200 rounded px-2 py-1 text-xs"
            value={urgencyFilter}
            onChange={(e) =>
              setUrgencyFilter(e.target.value as UrgencyLevel | "all")
            }
          >
            <option value="all">All</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
        <div className="flex items-center gap-1.5">
          <label className="text-xs text-gray-500">Source</label>
          <select
            className="border border-gray-200 rounded px-2 py-1 text-xs"
            value={sourceFilter}
            onChange={(e) =>
              setSourceFilter(e.target.value as EventSource | "all")
            }
          >
            <option value="all">All</option>
            <option value="slack">Slack</option>
            <option value="github">GitHub</option>
            <option value="gmail">Gmail</option>
            <option value="calendar">Calendar</option>
          </select>
        </div>
        <div className="flex items-center gap-1.5 ml-auto">
          <label className="text-xs text-gray-500">Sort</label>
          <select
            className="border border-gray-200 rounded px-2 py-1 text-xs"
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as "urgency" | "created_at")
            }
          >
            <option value="urgency">By urgency</option>
            <option value="created_at">By time</option>
          </select>
        </div>
        <span className="text-xs text-gray-400">{filtered.length} item{filtered.length !== 1 ? "s" : ""}</span>
      </div>

      {/* Cards */}
      {filtered.length === 0 && (
        <div className="text-center py-12 text-gray-400 text-sm">
          No pending items.
        </div>
      )}
      {filtered.map((s) => (
        <SuggestionCard
          key={s.id}
          suggestion={s}
          onApprove={handleApprove}
          onDismiss={handleDismiss}
        />
      ))}
    </div>
  );
}
