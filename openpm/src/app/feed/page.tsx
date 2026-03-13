import { LiveFeed } from "@/components/feed/LiveFeed";

export default function FeedPage() {
  return (
    <div>
      <h1 className="text-lg font-semibold text-gray-900 mb-4">Live Feed</h1>
      <LiveFeed />
    </div>
  );
}
