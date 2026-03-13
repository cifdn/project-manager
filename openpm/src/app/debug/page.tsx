import { AgentDebugView } from "@/components/debug/AgentDebugView";

export default function DebugPage() {
  return (
    <div>
      <div className="mb-4">
        <h1 className="text-lg font-semibold text-gray-900">Agent Debug</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Step-by-step reasoning trace for the last 50 processed suggestions.
        </p>
      </div>
      <AgentDebugView />
    </div>
  );
}
