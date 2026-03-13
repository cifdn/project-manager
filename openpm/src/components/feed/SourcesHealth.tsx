"use client";

import { useEffect, useState } from "react";

interface ChannelStatus {
  id: string;
  source: "gmail" | "calendar";
  channel_id: string;
  resource_id: string;
  expiration: string;
  created_at: string;
  hours_until_expiry: number;
  status: "active" | "expiring_soon" | "expired";
}

const SOURCE_DOCS: Record<string, { label: string; desc: string }> = {
  slack: {
    label: "Slack",
    desc: "Event API — receives messages, mentions, and DMs via an app installation.",
  },
  github: {
    label: "GitHub",
    desc: "Repository webhooks — receives issues, PRs, review comments, and discussions.",
  },
  gmail: {
    label: "Gmail",
    desc:
      "Google Cloud Pub/Sub push — delivers new email notifications. Channel renews every ~7 days.",
  },
  calendar: {
    label: "Google Calendar",
    desc:
      "Push notification API — delivers new invites and event changes. Channel renews every ~7 days.",
  },
};

export function SourcesHealth() {
  const [channels, setChannels] = useState<ChannelStatus[]>([]);
  const [renewing, setRenewing] = useState(false);
  const [renewResult, setRenewResult] = useState<string | null>(null);

  function load() {
    fetch("/api/sources/health")
      .then((r) => r.json())
      .then((data: unknown) => {
        const typed = data as { channels?: ChannelStatus[] };
        setChannels(typed.channels ?? []);
      });
  }

  useEffect(load, []);

  async function handleRenew() {
    setRenewing(true);
    setRenewResult(null);
    try {
      const res = await fetch("/api/sources/renew", { method: "POST" });
      if (res.ok) {
        setRenewResult("Channels renewed successfully.");
        load();
      } else {
        setRenewResult("Renewal failed — check server logs.");
      }
    } finally {
      setRenewing(false);
    }
  }

  const statusStyles = {
    active: "bg-green-100 text-green-700",
    expiring_soon: "bg-yellow-100 text-yellow-700",
    expired: "bg-red-100 text-red-700",
  } as const;

  const channelMap = Object.fromEntries(channels.map((c) => [c.source, c]));

  return (
    <div className="space-y-4">
      {Object.entries(SOURCE_DOCS).map(([source, { label, desc }]) => {
        const ch = channelMap[source];
        return (
          <div
            key={source}
            className="bg-white border border-gray-200 rounded-lg p-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-gray-800">{label}</h3>
                <p className="text-xs text-gray-500 mt-0.5">{desc}</p>
              </div>
              {ch ? (
                <span
                  className={`text-xs px-2 py-0.5 rounded font-medium ${statusStyles[ch.status]}`}
                >
                  {ch.status === "active"
                    ? `Active · expires in ${ch.hours_until_expiry}h`
                    : ch.status === "expiring_soon"
                      ? `Expiring in ${ch.hours_until_expiry}h`
                      : "Expired"}
                </span>
              ) : source === "slack" || source === "github" ? (
                <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded">
                  Persistent
                </span>
              ) : (
                <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded">
                  Not registered
                </span>
              )}
            </div>
          </div>
        );
      })}

      <div className="flex items-center gap-3 pt-2">
        <button
          onClick={handleRenew}
          disabled={renewing}
          className="text-sm px-4 py-2 bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:opacity-50"
        >
          {renewing ? "Renewing…" : "Renew Gmail & Calendar channels"}
        </button>
        {renewResult && (
          <span className="text-xs text-gray-500">{renewResult}</span>
        )}
      </div>
    </div>
  );
}
