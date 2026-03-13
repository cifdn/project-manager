"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import type { IncomingEvent } from "@/types";
import { SourceBadge } from "@/components/ui/badges";

export function LiveFeed() {
  const [events, setEvents] = useState<IncomingEvent[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Initial load — last 50 events
    supabase
      .from("events")
      .select("*")
      .order("received_at", { ascending: false })
      .limit(50)
      .then(({ data }) => {
        if (data) setEvents(data as IncomingEvent[]);
      });

    // Realtime subscription
    const channel = supabase
      .channel("live-feed")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "events" },
        (payload) => {
          setEvents((prev) => [payload.new as IncomingEvent, ...prev].slice(0, 200));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return (
    <div className="space-y-2">
      {events.length === 0 && (
        <p className="text-sm text-gray-400 text-center py-8">
          No events yet. Awaiting inbound activity…
        </p>
      )}
      {events.map((event) => (
        <div
          key={event.id}
          className="flex items-start gap-3 p-3 rounded-lg bg-white border border-gray-100 text-sm"
        >
          <SourceBadge source={event.source} />
          <div className="min-w-0 flex-1">
            <span className="font-mono text-xs text-gray-500">
              {event.event_type}
            </span>
            {event.processed ? (
              <span className="ml-2 text-xs text-green-500">processed</span>
            ) : (
              <span className="ml-2 text-xs text-yellow-500">queued</span>
            )}
          </div>
          <span className="text-xs text-gray-400 whitespace-nowrap">
            {new Date(event.received_at).toLocaleTimeString()}
          </span>
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
}
