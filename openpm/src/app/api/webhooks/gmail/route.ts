import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/client";

/**
 * Gmail webhook receiver via Google Cloud Pub/Sub push subscription.
 * Pub/Sub delivers base64-encoded message data wrapping the Gmail notification.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Extract the Pub/Sub message
  const message = body.message as Record<string, unknown> | undefined;
  if (!message) {
    return NextResponse.json({ error: "Missing message" }, { status: 400 });
  }

  // Decode base64 notification data
  let notificationData: Record<string, unknown> = {};
  if (typeof message.data === "string") {
    try {
      const decoded = Buffer.from(message.data, "base64").toString("utf-8");
      notificationData = JSON.parse(decoded);
    } catch {
      // Non-JSON notification data — still record the raw message
    }
  }

  const payload = {
    pubsub_message_id: message.messageId,
    subscription: body.subscription,
    notification: notificationData,
  };

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("events")
    .insert({
      source: "gmail",
      event_type: "gmail.notification",
      payload,
      raw: JSON.stringify(body),
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("Failed to store Gmail event:", error);
    return NextResponse.json({ error: "Storage failed" }, { status: 500 });
  }

  // Pub/Sub expects a 2xx response to acknowledge delivery
  return NextResponse.json({ ok: true });
}
