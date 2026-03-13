import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/client";

export async function GET(): Promise<NextResponse> {
  const supabase = createAdminClient();

  const { data: channels, error } = await supabase
    .from("webhook_channels")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: "Failed to fetch channels" }, { status: 500 });
  }

  const now = new Date();
  const enriched = (channels ?? []).map((ch) => {
    const expiresAt = new Date(ch.expiration);
    const msUntilExpiry = expiresAt.getTime() - now.getTime();
    const hoursUntilExpiry = Math.floor(msUntilExpiry / (1000 * 60 * 60));

    return {
      ...ch,
      hours_until_expiry: hoursUntilExpiry,
      status:
        msUntilExpiry < 0
          ? "expired"
          : msUntilExpiry < 24 * 60 * 60 * 1000
            ? "expiring_soon"
            : "active",
    };
  });

  return NextResponse.json({ channels: enriched });
}
