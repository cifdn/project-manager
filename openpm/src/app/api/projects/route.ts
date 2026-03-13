import { NextRequest, NextResponse } from "next/server";
import { listProjects, syncProjectsFromNotion } from "@/lib/notion/projects";
import { createAdminClient } from "@/lib/supabase/client";

/**
 * GET /api/projects
 * Returns all cached project summaries ordered by name.
 */
export async function GET(): Promise<NextResponse> {
  try {
    const projects = await listProjects();
    return NextResponse.json({ projects });
  } catch (err) {
    console.error("Failed to list projects:", err);
    return NextResponse.json({ error: "Failed to fetch projects" }, { status: 500 });
  }
}

/**
 * POST /api/projects
 * Body: { "action": "add", "name": "...", "notion_database_id": "..." }
 *   Upserts a single project into the projects table.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: { action?: string; name?: string; notion_database_id?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (body.action === "add") {
    const name = (body.name ?? "").trim();
    const notion_database_id = (body.notion_database_id ?? "").trim();
    if (!name || !notion_database_id) {
      return NextResponse.json(
        { error: "name and notion_database_id are required" },
        { status: 400 }
      );
    }
    try {
      const supabase = createAdminClient();
      const { data, error } = await supabase
        .from("projects")
        .upsert({ name, notion_database_id }, { onConflict: "name" })
        .select()
        .single();
      if (error) throw error;
      return NextResponse.json({ ok: true, project: data });
    } catch (err) {
      console.error("Failed to add project:", err);
      return NextResponse.json({ error: "Add failed" }, { status: 500 });
    }
  }

  if (body.action === "sync") {
    try {
      const count = await syncProjectsFromNotion();
      return NextResponse.json({ ok: true, synced: count });
    } catch (err) {
      console.error("Failed to sync projects from Notion:", err);
      return NextResponse.json({ error: "Sync failed" }, { status: 500 });
    }
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
