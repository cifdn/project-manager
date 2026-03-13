import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/client";
import { verifyGitHubSignature } from "@/lib/webhooks/verify";

// GitHub events we care about
const RELEVANT_EVENTS = new Set([
  "issues",
  "issue_comment",
  "pull_request",
  "pull_request_review",
  "pull_request_review_comment",
  "discussion",
  "discussion_comment",
]);

export async function POST(req: NextRequest): Promise<NextResponse> {
  const rawBody = await req.text();

  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Server misconfiguration" }, { status: 500 });
  }

  const signature = req.headers.get("x-hub-signature-256");
  if (!verifyGitHubSignature(secret, signature, rawBody)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const eventType = req.headers.get("x-github-event") || "unknown";

  // Ignore events we don't need to process
  if (!RELEVANT_EVENTS.has(eventType)) {
    return NextResponse.json({ ok: true });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Skip bot-generated actions
  const sender = payload.sender as Record<string, unknown> | undefined;
  if (sender?.type === "Bot") {
    return NextResponse.json({ ok: true });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("events")
    .insert({
      source: "github",
      event_type: eventType,
      payload,
      raw: rawBody,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("Failed to store GitHub event:", error);
    return NextResponse.json({ error: "Storage failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
