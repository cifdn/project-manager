import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/client";

/**
 * Google Calendar push notification receiver.
 * Calendar sends a lightweight ping; we record the channel/resource IDs and
 * enqueue for the processor, which will fetch the changed events via the API.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const channelId = req.headers.get("x-goog-channel-id");
  const resourceId = req.headers.get("x-goog-resource-id");
  const resourceState = req.headers.get("x-goog-resource-state");
  const messageNumber = req.headers.get("x-goog-message-number");

  // "sync" is the initial confirmation ping — acknowledge and ignore
  if (resourceState === "sync") {
    return new NextResponse(null, { status: 200 });
  }

  if (!channelId || !resourceId) {
    return NextResponse.json({ error: "Missing channel headers" }, { status: 400 });
  }

  const payload = {
    channel_id: channelId,
    resource_id: resourceId,
    resource_state: resourceState,
    message_number: messageNumber,
  };

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("events")
    .insert({
      source: "calendar",
      event_type: `calendar.${resourceState || "update"}`,
      payload,
      raw: JSON.stringify(payload),
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("Failed to store Calendar event:", error);
    return NextResponse.json({ error: "Storage failed" }, { status: 500 });
  }

  return new NextResponse(null, { status: 200 });
}
