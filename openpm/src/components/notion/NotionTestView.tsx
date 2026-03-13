"use client";

import React, { useEffect, useState } from "react";
import type { NotionProject, NotionProjectTask, Project } from "@/types";

interface TestData {
  notionProjects: NotionProject[];
  dbProjects: Project[];
}

export function NotionTestView() {
  const [data, setData] = useState<TestData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<string | null>(null);
  const [expandedProjects, setExpandedProjects] = useState<Set<string>>(new Set());

  function toggleProject(id: string) {
    setExpandedProjects((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function taskStatusClass(status: string): string {
    const s = status.toLowerCase();
    if (s === "done" || s === "complete" || s === "completed") return "bg-green-100 text-green-700";
    if (s === "in progress" || s === "in-progress" || s === "doing") return "bg-blue-100 text-blue-700";
    if (s === "not started" || s === "todo") return "bg-gray-100 text-gray-500";
    if (s === "blocked" || s === "cancelled" || s === "canceled") return "bg-red-100 text-red-600";
    return "bg-gray-100 text-gray-500";
  }

  function load() {
    setLoading(true);
    setError(null);
    fetch("/api/notion/test")
      .then((r) => r.json())
      .then((d: unknown) => {
        const typed = d as { notionProjects?: NotionProject[]; dbProjects?: Project[]; error?: string };
        if (typed.error) {
          setError(typed.error);
        } else {
          setData({ notionProjects: typed.notionProjects ?? [], dbProjects: typed.dbProjects ?? [] });
        }
      })
      .catch((e: unknown) => setError(String(e)))
      .finally(() => setLoading(false));
  }

  function syncToDb() {
    setSyncing(true);
    setSyncResult(null);
    fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sync" }),
    })
      .then((r) => r.json())
      .then((d: unknown) => {
        const typed = d as { ok?: boolean; synced?: number; error?: string };
        if (typed.error) {
          setSyncResult(`Error: ${typed.error}`);
        } else {
          setSyncResult(`Synced ${typed.synced} project${typed.synced === 1 ? "" : "s"}.`);
          load();
        }
      })
      .catch((e: unknown) => setSyncResult(`Error: ${String(e)}`))
      .finally(() => setSyncing(false));
  }

  useEffect(load, []);

  if (loading) {
    return <p className="text-sm text-gray-400">Fetching from Notion and database…</p>;
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-700">
        <strong>Error:</strong> {error}
      </div>
    );
  }

  const { notionProjects, dbProjects } = data!;

  // Group Notion projects by database_id (category)
  const notionByCategory = notionProjects.reduce<Map<string, { category: string; database_id: string; projects: typeof notionProjects }>>(
    (acc, p) => {
      const key = p.database_id;
      if (!acc.has(key)) acc.set(key, { category: p.category, database_id: p.database_id, projects: [] });
      acc.get(key)!.projects.push(p);
      return acc;
    },
    new Map()
  );

  // Group DB projects by category
  const dbByCategory = dbProjects.reduce<Map<string, { category: string; projects: typeof dbProjects }>>(
    (acc, p) => {
      const key = p.category ?? p.notion_database_id;
      if (!acc.has(key)) acc.set(key, { category: p.category ?? "Uncategorised", projects: [] });
      acc.get(key)!.projects.push(p);
      return acc;
    },
    new Map()
  );

  // Names already in DB (per notion project name) for "In DB?" highlighting
  const dbProjectNames = new Set(dbProjects.map((p) => p.name));

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3">
        <button
          onClick={load}
          className="px-3 py-1.5 text-xs bg-gray-100 text-gray-700 rounded hover:bg-gray-200 transition-colors"
        >
          Refresh
        </button>
        <button
          onClick={syncToDb}
          disabled={syncing}
          className="px-3 py-1.5 text-xs bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:opacity-50 transition-colors"
        >
          {syncing ? "Syncing…" : "Sync to DB"}
        </button>
        {syncResult && (
          <span className={`text-xs ${
            syncResult.startsWith("Error") ? "text-red-600" : "text-green-700"
          }`}>
            {syncResult}
          </span>
        )}
      </div>

      {/* Projects from Notion — one section per database/category */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-gray-800">Projects in Notion</h2>
          <span className="text-xs bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded font-medium">
            {notionProjects.length}
          </span>
          <span className="text-xs text-gray-400">
            from{" "}
            <code className="bg-gray-100 px-1 rounded">NOTION_PROJECTS_DATABASE_IDS</code>
          </span>
        </div>

        {notionProjects.length === 0 ? (
          <p className="text-xs text-gray-400 px-1 py-2">
            No projects found. Make sure{" "}
            <code className="bg-gray-100 px-1 rounded">NOTION_PROJECTS_DATABASE_IDS</code> is set
            and the integration has access.
          </p>
        ) : (
          Array.from(notionByCategory.values()).map(({ category, database_id, projects }) => (
            <section key={database_id} className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2 bg-gray-50">
                <h3 className="text-sm font-semibold text-gray-800">{category}</h3>
                <span className="text-xs bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded font-medium">
                  {projects.length}
                </span>
                <span className="font-mono text-xs text-gray-400 truncate max-w-xs">{database_id}</span>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-gray-500 border-b border-gray-100">
                    <th className="text-left px-5 py-2 font-medium">Name</th>
                    <th className="text-left px-5 py-2 font-medium">Status</th>
                    <th className="text-left px-5 py-2 font-medium">Tasks</th>
                    <th className="text-left px-5 py-2 font-medium">In DB?</th>
                    <th className="text-left px-5 py-2 font-medium">Link</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map((p) => {
                    const isExpanded = expandedProjects.has(p.id);
                    const tasks: NotionProjectTask[] = p.tasks ?? [];
                    return (
                      <React.Fragment key={p.id}>
                        <tr className="border-b border-gray-50 hover:bg-gray-50">
                          <td className="px-5 py-2.5 font-medium text-gray-900">{p.name}</td>
                          <td className="px-5 py-2.5">
                            <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">
                              {p.status}
                            </span>
                          </td>
                          <td className="px-5 py-2.5">
                            {tasks.length > 0 ? (
                              <button
                                onClick={() => toggleProject(p.id)}
                                className="flex items-center gap-1 text-xs text-indigo-600 hover:underline"
                              >
                                <span className="bg-indigo-50 px-1.5 py-0.5 rounded font-medium">
                                  {tasks.length}
                                </span>
                                {isExpanded ? "▲ hide" : "▼ show"}
                              </button>
                            ) : (
                              <span className="text-xs text-gray-300">—</span>
                            )}
                          </td>
                          <td className="px-5 py-2.5">
                            {dbProjectNames.has(p.name) ? (
                              <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded font-medium">
                                Yes
                              </span>
                            ) : (
                              <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded font-medium">
                                No
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-2.5">
                            {p.url ? (
                              <a
                                href={p.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-indigo-600 hover:underline"
                              >
                                Open ↗
                              </a>
                            ) : (
                              <span className="text-xs text-gray-300">—</span>
                            )}
                          </td>
                        </tr>
                        {isExpanded && tasks.length > 0 && (
                          <tr key={`${p.id}-tasks`} className="bg-gray-50 border-b border-gray-100">
                            <td colSpan={5} className="px-8 py-3">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="text-gray-400 border-b border-gray-200">
                                    <th className="text-left py-1 pr-4 font-medium">Task</th>
                                    <th className="text-left py-1 pr-4 font-medium">Status</th>
                                    <th className="text-left py-1 pr-4 font-medium">Due</th>
                                    <th className="text-left py-1 font-medium">Link</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {tasks.map((t) => (
                                    <tr key={t.id} className="border-b border-gray-100 last:border-0">
                                      <td className="py-1.5 pr-4 font-medium text-gray-700">{t.title}</td>
                                      <td className="py-1.5 pr-4">
                                        <span className={`px-2 py-0.5 rounded font-medium ${taskStatusClass(t.status)}`}>
                                          {t.status}
                                        </span>
                                      </td>
                                      <td className="py-1.5 pr-4 text-gray-400">
                                        {t.due_date ?? <span className="text-gray-300">—</span>}
                                      </td>
                                      <td className="py-1.5">
                                        {t.url ? (
                                          <a
                                            href={t.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-indigo-500 hover:underline"
                                          >
                                            Open ↗
                                          </a>
                                        ) : (
                                          <span className="text-gray-300">—</span>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </section>
          ))
        )}
      </div>

      {/* Projects in Supabase DB — one section per category */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-gray-800">Projects in database</h2>
          <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded font-medium">
            {dbProjects.length}
          </span>
        </div>

        {dbProjects.length === 0 ? (
          <p className="text-xs text-gray-400 px-1 py-2">
            No projects in the database yet. Go to Settings to add or sync.
          </p>
        ) : (
          Array.from(dbByCategory.values()).map(({ category, projects }) => (
            <section key={category} className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2 bg-gray-50">
                <h3 className="text-sm font-semibold text-gray-800">{category}</h3>
                <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded font-medium">
                  {projects.length}
                </span>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-gray-500 border-b border-gray-100">
                    <th className="text-left px-5 py-2 font-medium">Name</th>
                    <th className="text-left px-5 py-2 font-medium">Status</th>
                    <th className="text-left px-5 py-2 font-medium">AI Summary</th>
                    <th className="text-right px-5 py-2 font-medium">Open</th>
                    <th className="text-right px-5 py-2 font-medium">High</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map((p) => (
                    <tr key={p.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50">
                      <td className="px-5 py-2.5 font-medium text-gray-900 whitespace-nowrap">{p.name}</td>
                      <td className="px-5 py-2.5 whitespace-nowrap">
                        <span
                          className={`text-xs px-2 py-0.5 rounded font-medium ${
                            p.status === "active"
                              ? "bg-green-100 text-green-700"
                              : p.status === "paused"
                              ? "bg-yellow-100 text-yellow-700"
                              : "bg-gray-100 text-gray-500"
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="px-5 py-2.5 text-xs text-gray-600 max-w-md">
                        {p.summary ?? (
                          <span className="text-gray-300 italic">Not yet analysed</span>
                        )}
                        {p.summary_updated_at && (
                          <span className="block text-gray-300 mt-0.5">
                            {new Date(p.summary_updated_at).toLocaleString()}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-2.5 text-right text-gray-700">{p.open_task_count}</td>
                      <td className="px-5 py-2.5 text-right text-gray-700">{p.high_urgency_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
