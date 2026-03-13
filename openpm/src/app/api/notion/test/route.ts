import { NextResponse } from "next/server";
import { fetchNotionProjects, fetchTasksForProject } from "@/lib/notion/client";
import { listProjects } from "@/lib/notion/projects";

/**
 * GET /api/notion/test
 * Returns projects from Notion databases (NOTION_PROJECTS_DATABASE_IDS)
 * alongside the cached projects from Supabase.
 * Each Notion project includes its linked tasks and their statuses.
 */
export async function GET(): Promise<NextResponse> {
  try {
    const [notionProjects, dbProjects] = await Promise.all([
      fetchNotionProjects(),
      listProjects(),
    ]);

    const notionProjectsWithTasks = await Promise.all(
      notionProjects.map(async (p) => {
        try {
          const tasks = await fetchTasksForProject(p.name, p.id);
          return { ...p, tasks };
        } catch {
          return { ...p, tasks: [] };
        }
      })
    );

    return NextResponse.json({ notionProjects: notionProjectsWithTasks, dbProjects });
  } catch (err) {
    console.error("Notion test fetch failed:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
