import { NotionTestView } from "@/components/notion/NotionTestView";
import Link from "next/link";

export default function NotionTestPage() {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <h1 className="text-lg font-semibold text-gray-900">Notion — Projects</h1>
        <Link
          href="/settings"
          className="text-xs text-indigo-600 hover:underline"
        >
          ← Settings
        </Link>
      </div>
      <p className="text-sm text-gray-500 mb-6">
        Live view of projects fetched directly from Notion and from the Supabase cache.
      </p>
      <NotionTestView />
    </div>
  );
}
