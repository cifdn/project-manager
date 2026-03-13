import { createAdminClient } from "@/lib/supabase/client";
import { fetchNotionProjects, fetchPageMarkdown, fetchTasksForProject } from "@/lib/notion/client";
import { analyzeProject } from "@/lib/gemini/process";
import type { Project } from "@/types";

/** Returns the first task database ID from the env var — used as a fallback. */
function getDefaultTasksDatabaseId(): string {
  const raw = process.env.NOTION_TASKS_DATABASE_IDS ?? process.env.NOTION_TASKS_DATABASE_ID;
  if (!raw) throw new Error("NOTION_TASKS_DATABASE_IDS is not set");
  return raw.split(",").map((s) => s.trim()).filter(Boolean)[0];
}

/**
 * Recomputes cached stats for a project and upserts the row in Supabase.
 * - open_task_count: approved suggestions for this project
 * - high_urgency_count: approved suggestions with urgency = "high"
 * - last_task_at: updated_at of the most recently approved suggestion
 *
 * If the project row doesn't exist yet it is created, resolving the Notion
 * database ID from the env var map.
 */
export async function refreshProjectSummary(projectName: string): Promise<void> {
  if (!projectName) return;

  const supabase = createAdminClient();

  const { data: approved } = await supabase
    .from("suggestions")
    .select("urgency, updated_at")
    .eq("project", projectName)
    .eq("status", "approved")
    .order("updated_at", { ascending: false });

  const open_task_count = approved?.length ?? 0;
  const high_urgency_count =
    approved?.filter((s) => s.urgency === "high").length ?? 0;
  const last_task_at = approved?.[0]?.updated_at ?? null;

  const notion_database_id = getDefaultTasksDatabaseId();

  const { error } = await supabase.from("projects").upsert(
    {
      name: projectName,
      notion_database_id,
      open_task_count,
      high_urgency_count,
      last_task_at,
    },
    { onConflict: "name" }
  );

  if (error) throw error;
}

/**
 * Upserts every project currently in the Notion projects databases into Supabase.
 * Uses the Notion page name as the project key and its parent database ID as the
 * notion_database_id (the tasks database where new tasks will be created).
 * Returns the count of projects upserted.
 */
export async function syncProjectsFromNotion(): Promise<number> {
  const notionProjects = await fetchNotionProjects();
  if (notionProjects.length === 0) return 0;

  // Analyse each project sequentially to avoid hitting Gemini rate limits.
  const analysed: Array<{
    name: string;
    notion_database_id: string;
    category: string;
    status: "active" | "paused" | "archived";
    summary: string;
    summary_updated_at: string;
  }> = [];
  for (const p of notionProjects) {
    const [pageMarkdown, tasks] = await Promise.all([
      fetchPageMarkdown(p.id),
      fetchTasksForProject(p.name, p.id),
    ]);

    const taskInput = tasks.map((t) => ({
      title: t.title,
      status: t.status,
      due_date: t.due_date,
    }));

    const analysis = await analyzeProject(p.name, pageMarkdown, taskInput);

    analysed.push({
      name: p.name,
      notion_database_id: p.database_id,
      category: p.category,
      status:
        (p.status === "active" || p.status === "paused" || p.status === "archived")
          ? p.status
          : ("active" as const),
      summary: analysis.summary,
      summary_updated_at: new Date().toISOString(),
    });
  }

  const supabase = createAdminClient();
  const { error } = await supabase
    .from("projects")
    .upsert(analysed, { onConflict: "name", ignoreDuplicates: false });

  if (error) throw error;
  return analysed.length;
}

/**
 * Returns all project summaries ordered by name.
 */
export async function listProjects(): Promise<Project[]> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw error;
  return (data ?? []) as Project[];
}
