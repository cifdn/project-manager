import type { UrgencyLevel, EventSource } from "@/types";

export function UrgencyBadge({ urgency }: { urgency: UrgencyLevel }) {
  const styles = {
    high: "bg-red-100 text-red-800 border border-red-200",
    medium: "bg-yellow-100 text-yellow-800 border border-yellow-200",
    low: "bg-green-100 text-green-800 border border-green-200",
  } as const;

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${styles[urgency]}`}
    >
      {urgency}
    </span>
  );
}

export function SourceBadge({ source }: { source: EventSource }) {
  const styles: Record<EventSource, string> = {
    slack: "bg-purple-100 text-purple-800",
    github: "bg-gray-100 text-gray-800",
    gmail: "bg-blue-100 text-blue-800",
    calendar: "bg-orange-100 text-orange-800",
  };

  const icons: Record<EventSource, string> = {
    slack: "S",
    github: "G",
    gmail: "M",
    calendar: "C",
  };

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${styles[source]}`}
    >
      <span className="font-bold">{icons[source]}</span>
      {source}
    </span>
  );
}

export function Button({
  children,
  onClick,
  variant = "primary",
  size = "sm",
  disabled = false,
  className = "",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
}) {
  const base =
    "inline-flex items-center justify-center font-medium rounded transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed";

  const variants = {
    primary: "bg-indigo-600 text-white hover:bg-indigo-700 focus:ring-indigo-500",
    secondary:
      "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50 focus:ring-indigo-500",
    danger: "bg-red-600 text-white hover:bg-red-700 focus:ring-red-500",
    ghost: "text-gray-500 hover:text-gray-700 hover:bg-gray-100 focus:ring-indigo-500",
  };

  const sizes = {
    sm: "text-xs px-3 py-1.5",
    md: "text-sm px-4 py-2",
  };

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  );
}
