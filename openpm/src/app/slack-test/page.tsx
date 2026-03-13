"use client";

import { useState } from "react";
import type { SlackChannelWithLatest } from "@/app/api/slack/channels/route";

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function SlackTestPage() {
  const [channels, setChannels] = useState<SlackChannelWithLatest[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missingScopes, setMissingScopes] = useState<string[] | null>(null);
  const [dmWarning, setDmWarning] = useState<string | null>(null);
  const [fetched, setFetched] = useState(false);

  async function fetchChannels() {
    setLoading(true);
    setError(null);
    setMissingScopes(null);
    setDmWarning(null);
    try {
      const res = await fetch("/api/slack/channels");
      const json = (await res.json()) as {
        error?: string;
        needed?: string;
        required?: string[];
        hint?: string;
        channels?: SlackChannelWithLatest[];
        dmWarning?: string | null;
      };
      if (res.status === 403 && json.error === "missing_scope") {
        setMissingScopes(json.required ?? []);
        setError(json.hint ?? "Missing Slack OAuth scopes.");
        return;
      }
      if (!res.ok) throw new Error(json.error ?? "Request failed");
      setChannels(json.channels ?? []);
      if (json.dmWarning) setDmWarning(json.dmWarning);
      setFetched(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }

  function channelLabel(ch: SlackChannelWithLatest): string {
    if (ch.is_dm) return `DM • ${ch.displayName ?? ch.user ?? ch.id}`;
    if (ch.name) return `#${ch.name}`;
    return ch.id;
  }

  function truncate(text: string, max = 120): string {
    return text.length > max ? text.slice(0, max) + "…" : text;
  }

  const withMessages = channels.filter((c) => c.latest);
  const noMessages = channels.filter((c) => !c.latest);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Slack — Latest Messages</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Pulls the most recent message from every channel the bot can access.
          </p>
        </div>
        <button
          onClick={fetchChannels}
          disabled={loading}
          className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {loading ? "Fetching…" : fetched ? "Refresh" : "Fetch channels"}
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <p className="font-medium">{error}</p>
          {missingScopes && missingScopes.length > 0 && (
            <div className="mt-3">
              <p className="mb-1 text-red-600">Add these OAuth scopes to your Slack app at
                {" "}<a href="https://api.slack.com/apps" target="_blank" rel="noreferrer" className="underline">api.slack.com/apps</a>
                {" → OAuth & Permissions → Bot Token Scopes, then reinstall the app:"}
              </p>
              <ul className="ml-4 list-disc space-y-0.5">
                {missingScopes.map((s) => (
                  <li key={s} className="font-mono text-xs">{s}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {dmWarning && (
        <div className="mb-4 rounded border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
          <span className="font-medium">DMs unavailable:</span> {dmWarning}
        </div>
      )}

      {!fetched && !loading && (
        <div className="rounded border border-gray-200 bg-white px-6 py-12 text-center text-sm text-gray-400">
          Click <span className="font-medium text-gray-600">Fetch channels</span> to load messages.
        </div>
      )}

      {loading && (
        <div className="space-y-3">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="rounded border border-gray-200 bg-white p-4 animate-pulse">
              <div className="flex items-center gap-3">
                <div className="h-4 w-24 bg-gray-200 rounded" />
                <div className="h-3 w-12 bg-gray-100 rounded" />
              </div>
              <div className="mt-2 h-3 w-3/4 bg-gray-100 rounded" />
            </div>
          ))}
        </div>
      )}

      {fetched && !loading && (
        <>
          <p className="text-xs text-gray-400 mb-3">
            {channels.length} channel{channels.length !== 1 ? "s" : ""} —{" "}
            {withMessages.length} with messages
          </p>

          <div className="space-y-2">
            {withMessages.map((ch) => (
              <div
                key={ch.id}
                className="rounded border border-gray-200 bg-white px-4 py-3 hover:border-indigo-200 transition-colors"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-medium text-gray-900 truncate">
                      {channelLabel(ch)}
                    </span>
                    {ch.num_members > 0 && (
                      <span className="text-xs text-gray-400 shrink-0">
                        {ch.num_members} member{ch.num_members !== 1 ? "s" : ""}
                      </span>
                    )}
                    {!ch.is_member && !ch.is_dm && (
                      <span className="text-xs bg-yellow-100 text-yellow-700 px-1.5 py-0.5 rounded">
                        not a member
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-gray-400 shrink-0">
                    {timeAgo(ch.latest!.timestamp)}
                  </span>
                </div>
                <p className="mt-1 text-sm text-gray-600 leading-relaxed">
                  {truncate(ch.latest!.text)}
                </p>
                {ch.latest!.user && (
                  <p className="mt-0.5 text-xs text-gray-400">
                    user <span className="font-mono">{ch.latest!.user}</span>
                  </p>
                )}
              </div>
            ))}

            {noMessages.length > 0 && (
              <details className="mt-4">
                <summary className="cursor-pointer text-xs text-gray-400 hover:text-gray-600 select-none">
                  {noMessages.length} channel{noMessages.length !== 1 ? "s" : ""} with no accessible messages
                </summary>
                <div className="mt-2 space-y-1">
                  {noMessages.map((ch) => (
                    <div
                      key={ch.id}
                      className="flex items-center gap-2 rounded border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-500 flex-wrap"
                    >
                      <span>{channelLabel(ch)}</span>
                      {!ch.is_member && !ch.is_dm && (
                        <span className="bg-yellow-100 text-yellow-700 px-1 py-0.5 rounded">
                          not a member
                        </span>
                      )}
                      {ch.accessError && (
                        <span className="text-red-400 font-mono">{ch.accessError}</span>
                      )}
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        </>
      )}
    </div>
  );
}
