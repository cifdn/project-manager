import { google } from "googleapis";

function getOAuth2Client() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Google OAuth credentials are not fully configured");
  }

  const auth = new google.auth.OAuth2(clientId, clientSecret);
  auth.setCredentials({ refresh_token: refreshToken });
  return auth;
}

/**
 * Returns a plain-text summary of the user's calendar events
 * for the next 7 days — used as context for Gemini.
 */
export async function getCalendarContext(): Promise<string> {
  try {
    const auth = getOAuth2Client();
    const calendar = google.calendar({ version: "v3", auth });

    const now = new Date();
    const weekAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const res = await calendar.events.list({
      calendarId: "primary",
      timeMin: now.toISOString(),
      timeMax: weekAhead.toISOString(),
      singleEvents: true,
      orderBy: "startTime",
      maxResults: 20,
    });

    const events = res.data.items ?? [];
    if (events.length === 0) return "No upcoming events in the next 7 days.";

    return events
      .map((e) => {
        const start = e.start?.dateTime ?? e.start?.date ?? "?";
        return `- ${e.summary ?? "Untitled"} at ${start}`;
      })
      .join("\n");
  } catch (err) {
    console.error("Failed to fetch calendar context:", err);
    return "Calendar context unavailable.";
  }
}

/**
 * Register a Gmail push notification watch channel.
 * Channel expires after 7 days — must be renewed.
 */
export async function registerGmailWatch(appUrl: string): Promise<{
  channelId: string;
  resourceId: string;
  expiration: string;
}> {
  const auth = getOAuth2Client();
  const gmail = google.gmail({ version: "v1", auth });

  const topicName = process.env.GOOGLE_PUBSUB_TOPIC;
  if (!topicName) throw new Error("GOOGLE_PUBSUB_TOPIC is not set");

  const res = await gmail.users.watch({
    userId: "me",
    requestBody: {
      labelIds: ["INBOX"],
      topicName,
    },
  });

  return {
    channelId: res.data.historyId ?? crypto.randomUUID(),
    resourceId: res.data.historyId ?? "",
    expiration: new Date(Number(res.data.expiration)).toISOString(),
  };
}

/**
 * Register a Google Calendar push notification channel.
 * Channel expires after 7 days — must be renewed.
 */
export async function registerCalendarWatch(appUrl: string): Promise<{
  channelId: string;
  resourceId: string;
  expiration: string;
}> {
  const auth = getOAuth2Client();
  const calendar = google.calendar({ version: "v3", auth });

  const channelId = crypto.randomUUID();

  const res = await calendar.events.watch({
    calendarId: "primary",
    requestBody: {
      id: channelId,
      type: "web_hook",
      address: `${appUrl}/api/webhooks/calendar`,
    },
  });

  return {
    channelId: res.data.id ?? channelId,
    resourceId: res.data.resourceId ?? "",
    expiration: new Date(Number(res.data.expiration)).toISOString(),
  };
}

/**
 * Stop a Google Calendar watch channel.
 */
export async function stopCalendarWatch(
  channelId: string,
  resourceId: string
): Promise<void> {
  const auth = getOAuth2Client();
  const calendar = google.calendar({ version: "v3", auth });
  await calendar.channels.stop({
    requestBody: { id: channelId, resourceId },
  });
}
