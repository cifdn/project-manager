import { Client } from "@notionhq/client";
import type { NotionTask, NotionProject } from "@/types";

function getNotionClient(): Client {
  const apiKey = process.env.NOTION_API_KEY;
  if (!apiKey) throw new Error("NOTION_API_KEY is not set");
  return new Client({ auth: apiKey });
}

/**
 * Returns all task data source IDs from env vars.
 */
function getTasksDataSourceIds(): string[] {
  const raw = process.env.NOTION_TASKS_DATABASE_IDS ?? process.env.NOTION_TASKS_DATABASE_ID;
  if (!raw) throw new Error("NOTION_TASKS_DATABASE_IDS is not set.");
  return raw.split(",").map((id) => id.trim()).filter(Boolean);
}

/**
 * Resolves which data source ID to write a new task into.
 * Always uses the first ID from NOTION_TASKS_DATABASE_IDS.
 */
function resolveTargetDataSourceId(): string {
  return getTasksDataSourceIds()[0];
}

/**
 * Query a Notion data source using the SDK's dataSources.query() method.
 */
async function queryDataSource(
  data_source_id: string,
  body: {
    filter?: Record<string, unknown>;
    sorts?: Array<Record<string, unknown>>;
    page_size?: number;
    start_cursor?: string;
  }
): Promise<{ results: Array<Record<string, unknown>> }> {
  const notion = getNotionClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const response = await notion.dataSources.query({ data_source_id, ...body } as any);
  return response as { results: Array<Record<string, unknown>> };
}

/**
 * Fetch recent tasks from Notion for deduplication context.
 */
export async function fetchRecentTasks(): Promise<NotionTask[]> {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const dataSourceIds = getTasksDataSourceIds();

  const results = await Promise.all(
    dataSourceIds.map((dataSourceId) =>
      queryDataSource(dataSourceId, {
        filter: {
          timestamp: "last_edited_time",
          last_edited_time: { after: thirtyDaysAgo },
        },
        sorts: [{ timestamp: "last_edited_time", direction: "descending" }],
        page_size: 50,
      })
    )
  );

  return results.flatMap((response) =>
    response.results
      .filter((item) => (item as { object: string }).object === "page")
      .map((page) => {
        const props = (page.properties as Record<string, unknown>) ?? {};
        return {
          id: page.id as string,
          title: extractTitle(props),
          project: extractSelect(props, "Project"),
          status: extractSelect(props, "Status") ?? "unknown",
          url: (page.url as string) ?? "",
        };
      })
  );
}

/**
 * Create a new task in Notion.
 */
export async function createNotionTask(params: {
  title: string;
  description: string;
  project: string | null;
  urgency: "high" | "medium" | "low";
  due_date: string | null;
}): Promise<string> {
  const notion = getNotionClient();

  const targetId = resolveTargetDataSourceId();
  const titlePropName = await resolveTitlePropertyName(targetId);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const properties: any = {
    [titlePropName]: {
      title: [{ text: { content: params.title } }],
    },
    Status: {
      select: { name: "Not started" },
    },
    Priority: {
      select: {
        name:
          params.urgency === "high"
            ? "High"
            : params.urgency === "medium"
              ? "Medium"
              : "Low",
      },
    },
  };

  if (params.project) {
    properties["Project"] = { select: { name: params.project } };
  }

  if (params.due_date) {
    properties["Due date"] = { date: { start: params.due_date } };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const children: any[] = [];
  if (params.description) {
    children.push({
      object: "block",
      type: "paragraph",
      paragraph: {
        rich_text: [{ type: "text", text: { content: params.description } }],
      },
    });
  }

  const page = await notion.pages.create({
    parent: { database_id: targetId, type: "database_id" },
    properties,
    children,
  });

  return page.id;
}

/**
 * Fetch the full content of a Notion page as markdown.
 * Returns an empty string if the page has no readable content.
 */
export async function fetchPageMarkdown(pageId: string): Promise<string> {
  const notion = getNotionClient();
  try {
    const response = await notion.pages.retrieveMarkdown({ page_id: pageId });
    return response.markdown ?? "";
  } catch {
    return "";
  }
}

/**
 * Fetch tasks from a Notion tasks data source that belong to a given project,
 * ordered by due date descending (oldest first — soonest due at bottom).
 * Filters using a relation property filter on the project's page ID.
 * Returns up to 50 tasks.
 */
export async function fetchTasksForProject(
  projectName: string,
  projectPageId: string
): Promise<(NotionTask & { due_date: string | null })[]> {
  const dataSourceIds = getTasksDataSourceIds();

  const results = await Promise.all(
    dataSourceIds.map((dataSourceId) =>
      queryDataSource(dataSourceId, {
        filter: {
          property: "Project",
          relation: { contains: projectPageId },
        },
        sorts: [{ property: "Due date", direction: "ascending" }],
        page_size: 50,
      })
    )
  );

  return results.flatMap((response) =>
    response.results
      .filter((item) => (item as { object: string }).object === "page")
      .map((page) => {
        const props = (page.properties as Record<string, unknown>) ?? {};
        const dueProp = props["Due date"] as Record<string, unknown> | undefined;
        const due_date =
          ((dueProp?.date as Record<string, unknown> | undefined)?.start as string) ?? null;
        return {
          id: page.id as string,
          title: extractTitle(props),
          project: projectName,
          status: extractSelect(props, "Status") ?? "unknown",
          url: (page.url as string) ?? "",
          due_date,
        };
      })
  );
}

/**
 * Add a comment to an existing Notion page.
 */
export async function addNotionComment(
  pageId: string,
  comment: string
): Promise<void> {
  const notion = getNotionClient();
  await notion.comments.create({
    parent: { page_id: pageId },
    rich_text: [{ type: "text", text: { content: comment } }],
  });
}

/**
 * Fetches the human-readable title of a Notion database.
 * Falls back to the database ID string if the title cannot be retrieved.
 */
async function fetchDatabaseTitle(databaseId: string): Promise<string> {
  try {
    const notion = getNotionClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = await (notion.databases.retrieve as any)({ database_id: databaseId });
    const titleArr = db.title as Array<{ plain_text: string }> | undefined;
    const name = titleArr?.map((t: { plain_text: string }) => t.plain_text).join("").trim();
    return name || databaseId;
  } catch {
    return databaseId;
  }
}

/**
 * Fetch all projects from the read-only Notion projects databases
 * listed in NOTION_PROJECTS_DATABASE_IDS.
 * Each project carries a `category` equal to the database's own title,
 * so that multiple databases are kept separate.
 * Returns an empty array if the env var is not set.
 */
export async function fetchNotionProjects(): Promise<NotionProject[]> {
  const raw = process.env.NOTION_PROJECTS_DATABASE_IDS;
  if (!raw) return [];
  const databaseIds = raw.split(",").map((id) => id.trim()).filter(Boolean);

  const results = await Promise.all(
    databaseIds.map(async (dataSourceId) => {
      const [response, category] = await Promise.all([
        queryDataSource(dataSourceId, { page_size: 100 }),
        fetchDatabaseTitle(dataSourceId),
      ]);
      return response.results
        .filter((item) => (item as { object: string }).object === "page")
        .map((page) => {
          const props = (page.properties as Record<string, unknown>) ?? {};
          return {
            id: page.id as string,
            name: extractTitle(props),
            status: extractSelect(props, "Status") ?? "active",
            url: (page.url as string) ?? "",
            database_id: dataSourceId,
            category,
          };
        });
    })
  );

  return results.flat();
}

// --- Helpers ---

/** Module-level cache: data_source_id → title property name */
const titlePropNameCache = new Map<string, string>();

/**
 * Retrieve the data source schema and find the name of the title-type property.
 * Result is cached so only one API call is made per data source ID.
 */
async function resolveTitlePropertyName(dataSourceId: string): Promise<string> {
  if (titlePropNameCache.has(dataSourceId)) {
    return titlePropNameCache.get(dataSourceId)!;
  }
  try {
    const notion = getNotionClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const schema = await (notion.dataSources.retrieve as any)({ data_source_id: dataSourceId });
    const entry = Object.entries(
      (schema.properties ?? {}) as Record<string, { type?: string }>
    ).find(([, config]) => config.type === "title");
    const name = entry?.[0] ?? "Name";
    titlePropNameCache.set(dataSourceId, name);
    return name;
  } catch {
    return "Name";
  }
}

/**
 * Scan all properties and return the text of the first one whose type is
 * "title", regardless of what the property is named in the database.
 */
function extractTitle(props: Record<string, unknown>): string {
  for (const value of Object.values(props)) {
    const prop = value as Record<string, unknown>;
    if (prop.type === "title") {
      const titleArr = prop.title as Array<{ plain_text: string }> | undefined;
      const text = titleArr?.map((t) => t.plain_text).join("");
      if (text) return text;
    }
  }
  return "Untitled";
}

function extractSelect(
  props: Record<string, unknown>,
  key: string
): string | null {
  const prop = props[key] as Record<string, unknown> | undefined;
  if (!prop) return null;
  // Handle both Notion 'select' and 'status' property types
  const selectVal = (prop.select ?? prop.status) as Record<string, unknown> | undefined;
  return (selectVal?.name as string) ?? null;
}
