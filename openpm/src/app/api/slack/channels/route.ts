import { NextResponse } from "next/server";

export interface SlackMessage {
  user: string | null;
  text: string;
  ts: string;
  // ISO timestamp derived from ts
  timestamp: string;
}

export interface SlackChannelWithLatest {
  id: string;
  name?: string;
  user?: string;
  displayName?: string;
  is_dm: boolean;
  is_member: boolean;
  num_members: number;
  latest: SlackMessage | null;
  accessError?: string;      // set when history fetch fails
}

async function slackGet<T>(
  path: string,
  token: string,
  params?: Record<string, string>
): Promise<T> {
  const url = new URL(`https://slack.com/api/${path}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  }
  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
    next: { revalidate: 30 },
  });
  if (!res.ok) throw new Error(`Slack API ${path} returned ${res.status}`);
  const json = (await res.json()) as Record<string, unknown>;
  if (!json.ok) {
    if (json.error === "missing_scope") {
      const needed = (json.needed as string | undefined) ?? "unknown";
      throw new MissingScopeError(needed);
    }
    throw new Error(`Slack API error: ${json.error}`);
  }
  return json as T;
}

class MissingScopeError extends Error {
  constructor(public readonly needed: string) {
    super(`missing_scope: ${needed}`);
  }
}

export async function GET(): Promise<NextResponse> {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) {
    return NextResponse.json({ error: "SLACK_BOT_TOKEN not set" }, { status: 500 });
  }
  // User token is used for DM history — bot tokens can only read DMs the bot participates in
  const userToken = process.env.SLACK_USER_TOKEN;

  // 1. Fetch all non-archived channels the bot can see
  type ListResponse = {
    channels: { id: string; name?: string; user?: string; is_member: boolean; num_members: number }[];
    response_metadata?: { next_cursor?: string };
  };

  async function listAll(listToken: string, types: string): Promise<ListResponse["channels"]> {
    const acc: ListResponse["channels"] = [];
    let cur: string | undefined;
    do {
      const page = await slackGet<ListResponse>("conversations.list", listToken, {
        types,
        exclude_archived: "true",
        limit: "200",
        ...(cur ? { cursor: cur } : {}),
      });
      acc.push(...page.channels);
      cur = page.response_metadata?.next_cursor || undefined;
    } while (cur);
    return acc;
  }

  // Fetch channels/groups with bot token; DMs with user token (if available) so we
  // get the user's own conversations rather than bot-to-user DMs.
  let channels: ListResponse["channels"] = [];
  let dmWarning: string | undefined;

  // Bot token: public + private channels
  try {
    const botChannels = await listAll(token, "public_channel,private_channel");
    channels.push(...botChannels);
  } catch (err) {
    if (err instanceof MissingScopeError) {
      return NextResponse.json(
        {
          error: "missing_scope",
          needed: err.needed,
          tokenType: "bot",
          required: ["channels:read", "groups:read", "channels:history", "groups:history", "users:read"],
          hint: "Add these Bot Token Scopes to your Slack app (api.slack.com/apps → OAuth & Permissions → Bot Token Scopes), then reinstall.",
        },
        { status: 403 }
      );
    }
    throw err;
  }

  // User token (or bot token fallback): DMs
  const dmToken = userToken ?? token;
  try {
    const dmChannels = await listAll(dmToken, "im,mpim");
    channels.push(...dmChannels);
  } catch (err) {
    if (err instanceof MissingScopeError) {
      // Non-fatal: surface a warning but still return channels
      dmWarning = userToken
        ? "User token is missing im:read / mpim:history scopes. Add them under User Token Scopes, then reinstall."
        : "Bot token cannot list DMs. Set SLACK_USER_TOKEN with im:read + mpim:read User Token Scopes.";
    } else {
      // Unexpected error — log but don't crash
      console.error("DM listing failed:", err);
    }
  }

  // 2. Build a userId → display name map via users.list (requires users:read scope)
  type UsersListResponse = {
    members: { id: string; real_name?: string; profile?: { display_name?: string; real_name?: string } }[];
    response_metadata?: { next_cursor?: string };
  };
  const userMap = new Map<string, string>();
  try {
    let userCursor: string | undefined;
    do {
      const page = await slackGet<UsersListResponse>("users.list", token, {
        limit: "200",
        ...(userCursor ? { cursor: userCursor } : {}),
      });
      for (const member of page.members) {
        const name =
          member.profile?.display_name ||
          member.profile?.real_name ||
          member.real_name ||
          member.id;
        userMap.set(member.id, name);
      }
      userCursor = page.response_metadata?.next_cursor || undefined;
    } while (userCursor);
  } catch {
    // users:read not granted — fall back to showing IDs
  }

  // 3. Fetch the latest message for every channel in parallel
  // Skip Slackbot DM — it's noise
  const filtered = channels.filter((ch) => ch.user !== "USLACKBOT");
  const is_dm = (ch: { name?: string }) => !ch.name;

  type HistoryResponse = {
    messages: { user?: string; text: string; ts: string; subtype?: string }[];
  };

  const results: SlackChannelWithLatest[] = await Promise.all(
    filtered.map(async (ch) => {
      const dm = is_dm(ch);
      const displayName = ch.user ? (userMap.get(ch.user) ?? ch.user) : undefined;
      // DM channels were listed via user token, so history must also use user token
      const historyToken = dm && userToken ? userToken : token;
      try {
        const history = await slackGet<HistoryResponse>(
          "conversations.history",
          historyToken,
          { channel: ch.id, limit: "1" }
        );
        const msg = history.messages[0];
        const latest: SlackMessage | null = msg
          ? {
              user: msg.user ?? null,
              text: msg.text,
              ts: msg.ts,
              timestamp: new Date(parseFloat(msg.ts) * 1000).toISOString(),
            }
          : null;
        return { ...ch, is_dm: dm, displayName, latest };
      } catch (err) {
        const accessError = err instanceof Error ? err.message : String(err);
        return { ...ch, is_dm: dm, displayName, latest: null, accessError };
      }
    })
  );

  // Sort by most recent message first, channels with no messages last
  const label = (c: SlackChannelWithLatest) => c.name ?? c.user ?? c.id;
  results.sort((a, b) => {
    if (!a.latest && !b.latest) return label(a).localeCompare(label(b));
    if (!a.latest) return 1;
    if (!b.latest) return -1;
    return parseFloat(b.latest.ts) - parseFloat(a.latest.ts);
  });

  return NextResponse.json({ channels: results, dmWarning: dmWarning ?? null });
}
