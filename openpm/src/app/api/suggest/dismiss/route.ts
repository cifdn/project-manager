import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/client";

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: { id?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const id = body.id;
  if (!id || typeof id !== "string") {
    return NextResponse.json({ error: "Missing suggestion id" }, { status: 400 });
  }

  const supabase = createAdminClient();

  const { data: suggestion, error: fetchError } = await supabase
    .from("suggestions")
    .select("id, status")
    .eq("id", id)
    .single();

  if (fetchError || !suggestion) {
    return NextResponse.json({ error: "Suggestion not found" }, { status: 404 });
  }

  if (suggestion.status !== "pending") {
    return NextResponse.json(
      { error: "Suggestion is not pending" },
      { status: 409 }
    );
  }

  const { error } = await supabase
    .from("suggestions")
    .update({ status: "dismissed" })
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: "Update failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
