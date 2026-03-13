import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/client";
import { processEvent } from "@/lib/gemini/process";
import type { IncomingEvent } from "@/types";

/**
 * POST /api/process
 *
 * Receives { event_id } from a Supabase Database Webhook (INSERT on events),
 * runs the agentic pipeline, writes a suggestion row (if actionable), and
 * marks the event as processed.
 *
 * Protected by an optional PROCESS_API_KEY environment variable validated via
 * the x-api-key header.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  // ── Auth ────────────────────────────────────────────────────────────────
  const expectedKey = process.env.PROCESS_API_KEY;
  if (expectedKey) {
    const provided = req.headers.get("x-api-key");
    if (provided !== expectedKey) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  // ── Parse body ───────────────────────────────────────────────────────────
  let body: { event_id?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { event_id } = body;
  if (!event_id || typeof event_id !== "string") {
    return NextResponse.json({ error: "Missing event_id" }, { status: 400 });
  }

  const supabase = createAdminClient();

  // ── Fetch event ──────────────────────────────────────────────────────────
  const { data: event, error: fetchError } = await supabase
    .from("events")
    .select("*")
    .eq("id", event_id)
    .single();

  if (fetchError || !event) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  if (event.processed) {
    return NextResponse.json({ ok: true, skipped: true });
  }

  // ── Run agent ────────────────────────────────────────────────────────────
  try {
    const result = await processEvent(event as IncomingEvent);

    let suggestion_id: string | undefined;

    if (result.is_action_item && result.title) {
      const { data: inserted, error: insertError } = await supabase
        .from("suggestions")
        .insert({
          event_id: event.id,
          source: event.source,
          status: "pending",
          title: result.title,
          description: result.description ?? "",
          project: result.project ?? null,
          urgency: result.urgency ?? "medium",
          due_date: result.due_date ?? null,
          notion_page_id: null,
          notion_draft: result.notion_draft ?? null,
          email_draft: result.email_draft ?? null,
          reasoning_trace: result.trace.length > 0 ? result.trace : null,
          confidence: result.confidence ?? null,
        })
        .select("id")
        .single();

      if (insertError) {
        console.error("[/api/process] Failed to insert suggestion:", insertError);
      } else {
        suggestion_id = inserted?.id;
      }
    }

    // Mark event as processed regardless of whether a suggestion was created.
    await supabase
      .from("events")
      .update({ processed: true })
      .eq("id", event.id);

    return NextResponse.json({ ok: true, suggestion_id });
  } catch (err) {
    console.error("[/api/process] Agent pipeline failed:", err);
    // Return 500 so the Supabase webhook delivery is retried.
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
