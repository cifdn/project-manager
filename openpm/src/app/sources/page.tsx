import { SourcesHealth } from "@/components/feed/SourcesHealth";

export default function SourcesPage() {
  return (
    <div>
      <h1 className="text-lg font-semibold text-gray-900 mb-4">
        Sources — Webhook Health
      </h1>
      <SourcesHealth />
    </div>
  );
}
