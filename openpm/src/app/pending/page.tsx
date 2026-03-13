import { PendingQueue } from "@/components/review/PendingQueue";

export default function PendingPage() {
  return (
    <div>
      <h1 className="text-lg font-semibold text-gray-900 mb-4">
        Pending Approval
      </h1>
      <PendingQueue />
    </div>
  );
}
