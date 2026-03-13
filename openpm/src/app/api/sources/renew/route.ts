import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/client";
import {
  registerGmailWatch,
  registerCalendarWatch,
  stopCalendarWatch,
} from "@/lib/google/calendar";

/**
 * Renew Gmail and Calendar webhook channels before they expire.
 * Called by a scheduled job (Cloudflare Cron or QStash) every 6 days.
 * Can also be triggered manually via POST.
 *
 * Simple API key guard — this endpoint should not be publicly accessible.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const apiKey = req.headers.get("x-api-key");
  const expectedKey = process.env.RENEW_WEBHOOKS_API_KEY;

  if (!expectedKey || apiKey !== expectedKey) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl) {
    return NextResponse.json({ error: "APP_URL not configured" }, { status: 500 });
  }

  const supabase = createAdminClient();
  const results: Record<string, unknown> = {};

  // Renew Gmail watch
  try {
    const gmail = await registerGmailWatch(appUrl);
    await supabase.from("webhook_channels").upsert(
      {
        source: "gmail",
        channel_id: gmail.channelId,
        resource_id: gmail.resourceId,
        expiration: gmail.expiration,
      },
      { onConflict: "channel_id" }
    );
    results.gmail = { ok: true, expiration: gmail.expiration };
  } catch (err) {
    console.error("Gmail watch renewal failed:", err);
    results.gmail = { ok: false, error: String(err) };
  }

  // Renew Calendar watch — stop old channel first if it exists
  try {
    const { data: existing } = await supabase
      .from("webhook_channels")
      .select("channel_id, resource_id")
      .eq("source", "calendar")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing) {
      try {
        await stopCalendarWatch(existing.channel_id, existing.resource_id);
      } catch {
        // Ignore stop errors — channel may have already expired
      }
    }

    const cal = await registerCalendarWatch(appUrl);
    await supabase.from("webhook_channels").insert({
      source: "calendar",
      channel_id: cal.channelId,
      resource_id: cal.resourceId,
      expiration: cal.expiration,
    });

    results.calendar = { ok: true, expiration: cal.expiration };
  } catch (err) {
    console.error("Calendar watch renewal failed:", err);
    results.calendar = { ok: false, error: String(err) };
  }

  return NextResponse.json({ ok: true, results });
}
