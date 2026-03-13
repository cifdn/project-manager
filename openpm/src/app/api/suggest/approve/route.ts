import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/client";
import { createNotionTask, addNotionComment } from "@/lib/notion/client";
import { refreshProjectSummary } from "@/lib/notion/projects";

interface ApproveBody {
  title?: string;
  description?: string;
  project?: string | null;
  urgency?: "high" | "medium" | "low";
  due_date?: string | null;
  apply_notion_draft?: boolean;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let rawBody: ApproveBody & { id?: string } = {};
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const id = rawBody.id;
  if (!id || typeof id !== "string") {
    return NextResponse.json({ error: "Missing suggestion id" }, { status: 400 });
  }

  const supabase = createAdminClient();

  // Fetch the suggestion
  const { data: suggestion, error: fetchError } = await supabase
    .from("suggestions")
    .select("*")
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

  const body: ApproveBody = rawBody;

  const title = body.title ?? suggestion.title;
  const description = body.description ?? suggestion.description;
  const project = Object.prototype.hasOwnProperty.call(body, "project")
    ? body.project ?? null
    : suggestion.project;
  const urgency = body.urgency ?? suggestion.urgency;
  const due_date = Object.prototype.hasOwnProperty.call(body, "due_date")
    ? body.due_date ?? null
    : suggestion.due_date;

  // Write to Notion
  const notionPageId = await createNotionTask({
    title,
    description,
    project,
    urgency,
    due_date,
  });

  // Optionally apply the Notion page draft as a comment
  if (body.apply_notion_draft && suggestion.notion_draft && suggestion.notion_page_id) {
    await addNotionComment(suggestion.notion_page_id, suggestion.notion_draft);
  }

  // Mark suggestion as approved and store the Notion page ID
  const { error: updateError } = await supabase
    .from("suggestions")
    .update({
      status: "approved",
      notion_page_id: notionPageId,
      title,
      description,
      project,
      urgency,
      due_date,
    })
    .eq("id", id);

  if (updateError) {
    console.error("Failed to update suggestion status:", updateError);
    return NextResponse.json({ error: "Database update failed" }, { status: 500 });
  }

  // Refresh cached project summary (non-blocking — best effort)
  if (project) {
    void refreshProjectSummary(project).catch((err) =>
      console.error("refreshProjectSummary failed:", err)
    );
  }

  return NextResponse.json({ ok: true, notion_page_id: notionPageId });
}
