import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/client";
import { verifySlackSignature } from "@/lib/webhooks/verify";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const rawBody = await req.text();

  const signingSecret = process.env.SLACK_SIGNING_SECRET;
  if (!signingSecret) {
    return NextResponse.json({ error: "Server misconfiguration" }, { status: 500 });
  }

  const signature = req.headers.get("x-slack-signature");
  const timestamp = req.headers.get("x-slack-request-timestamp");

  if (!verifySlackSignature(signingSecret, signature, timestamp, rawBody)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Slack URL verification challenge
  if (payload.type === "url_verification") {
    return NextResponse.json({ challenge: payload.challenge });
  }

  // Only process message events
  const event = payload.event as Record<string, unknown> | undefined;
  if (!event) {
    return NextResponse.json({ ok: true });
  }

  const eventType = (event.type as string) || "unknown";

  // Filter bot messages to reduce noise
  if (event.bot_id || event.subtype === "bot_message") {
    return NextResponse.json({ ok: true });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("events")
    .insert({
      source: "slack",
      event_type: eventType,
      payload: payload as Record<string, unknown>,
      raw: rawBody,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("Failed to store Slack event:", error);
    return NextResponse.json({ error: "Storage failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
