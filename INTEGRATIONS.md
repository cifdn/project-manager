# External Integrations Setup Guide

This document explains how to obtain every value in `.env.local`.

---

## Table of Contents

1. [Supabase](#1-supabase)
2. [Gemini AI](#2-gemini-ai)
3. [Notion](#3-notion)
4. [Slack](#4-slack)
5. [GitHub](#5-github)
6. [Google (Gmail + Calendar)](#6-google-gmail--calendar)
7. [App / Internal Keys](#7-app--internal-keys)
8. [Deploying to Supabase (Schema)](#8-deploying-to-supabase-schema)

---

## 1. Supabase

**Variables:**

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SERVICE_ROLE_KEY=
```

**Steps:**

1. Go to [https://supabase.com](https://supabase.com) and open your project (or create one).
2. Navigate to **Project Settings → API**.
3. Copy **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
4. Copy **anon / public** key → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
5. Copy **service_role** key (keep this secret — never expose it client-side) → `SUPABASE_SERVICE_ROLE_KEY`

---

## 2. Gemini AI

**Variable:**

```
GEMINI_API_KEY=
```

**Steps:**

1. Go to [https://aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey).
2. Click **Create API key** and select the Google Cloud project you want to bill against.
3. Copy the key → `GEMINI_API_KEY`

> The same key must also be set as a Supabase Edge Function secret (see [Section 8](#8-supabase-edge-function-secrets)).

---

## 3. Notion

**Variables:**

```
NOTION_API_KEY=
NOTION_TASKS_DATABASE_IDS=
NOTION_PROJECTS_DATABASE_IDS=
NOTION_PROJECT_DATABASE_MAP=   # optional
```

### 3a. Create an Integration

1. Go to [https://www.notion.so/profile/integrations](https://www.notion.so/profile/integrations) and click **New integration**.
2. Give it a name (e.g. "Project Manager"), choose your workspace, and save.
3. Copy the **Internal Integration Secret** → `NOTION_API_KEY`

### 3b. Share Databases with the Integration

For every database you want to connect (tasks, projects, etc.):

1. Open the database page in Notion.
2. Click the `...` menu → **Connections** → find your integration and click **Confirm**.

### 3c. Get Database IDs

1. Open a database as a full page in Notion.
2. Look at the URL — it contains a 32-character hex ID:
   ```
   https://www.notion.so/<workspace>/<DATABASE_ID>?v=...
   ```
3. Repeat for every database you want to include.

### 3d. Configure the Environment Variables

**Single database (simplest):**
```
NOTION_TASKS_DATABASE_IDS=abc123def456...
NOTION_PROJECTS_DATABASE_IDS=xyz789...
```

**Multiple databases — comma-separated, no spaces:**
```
NOTION_TASKS_DATABASE_IDS=id1,id2,id3
NOTION_PROJECTS_DATABASE_IDS=id4,id5
```

`fetchRecentTasks` queries all IDs in parallel and merges the results. New tasks are written to whichever database matches the project routing rules below.

### 3e. Route Tasks to Specific Databases (optional)

By default, new tasks are always written to the **first** ID in `NOTION_TASKS_DATABASE_IDS`.
To send tasks for a particular project to a different database, use `NOTION_PROJECT_DATABASE_MAP`:

```
NOTION_PROJECT_DATABASE_MAP=Engineering:id2,Marketing:id3
```

- The key is the **exact project name** as it appears in Notion (case-insensitive match).
- Any project not listed falls back to the first ID in `NOTION_TASKS_DATABASE_IDS`.

> The Tasks database IDs are also required as Supabase Edge Function secrets. If you use multiple IDs, set them as the same comma-separated string:
> ```bash
> supabase secrets set NOTION_TASKS_DATABASE_IDS=id1,id2,id3
> ```

---

## 4. Slack

**Variables:**

```
SLACK_SIGNING_SECRET=
SLACK_BOT_TOKEN=
SLACK_USER_TOKEN=   # needed to read user-to-user DMs
```

### 4a. Create a Slack App

1. Go to [https://api.slack.com/apps](https://api.slack.com/apps) and click **Create New App → From scratch**.
2. Give it a name and select your workspace.

### 4b. Bot Token (`SLACK_BOT_TOKEN`)

1. In your app's settings, go to **OAuth & Permissions**.
2. Under **Bot Token Scopes**, add:
   - `channels:read`, `channels:history` — public channels
   - `groups:read`, `groups:history` — private channels
   - `im:read`, `im:history` — 1-on-1 DMs the bot participates in
   - `mpim:read`, `mpim:history` — group DMs the bot participates in
   - `users:read` — resolve user IDs to real names
   - `chat:write` — post messages
3. Click **Install to Workspace** and authorise.
4. Copy the **Bot User OAuth Token** (starts with `xoxb-`) → `SLACK_BOT_TOKEN`

### 4c. User Token (`SLACK_USER_TOKEN`)

A bot token can only read DMs where the **bot itself is a participant**. To read your personal user-to-user DMs you need a user token.

1. Still in **OAuth & Permissions**, scroll down to **User Token Scopes** (separate from Bot Token Scopes).
2. Add: `im:history`, `mpim:history`
3. Click **Reinstall to Workspace**.
4. Copy the **User OAuth Token** (starts with `xoxp-`) → `SLACK_USER_TOKEN`

> The app uses `SLACK_USER_TOKEN` only for DM history fetches and falls back to the bot token if it is not set.

### 4d. Signing Secret (`SLACK_SIGNING_SECRET`)

1. Go to **Basic Information** in your app settings.
2. Under **App Credentials**, copy the **Signing Secret** → `SLACK_SIGNING_SECRET`
   (Used to verify that incoming webhook payloads genuinely come from Slack.)

### 4e. Configure the Event Subscription Webhook

1. Go to **Event Subscriptions** and enable events.
2. Set the **Request URL** to:
   ```
   https://<your-domain>/api/webhooks/slack
   ```
   Slack will send a `url_verification` challenge — the app handles this automatically.
3. Under **Subscribe to bot events**, add the events you need (e.g. `message.channels`).
4. Save changes and reinstall the app if prompted.

---

## 5. GitHub

**Variable:**

```
GITHUB_WEBHOOK_SECRET=
```

The app listens to: `issues`, `issue_comment`, `pull_request`, `pull_request_review`, `pull_request_review_comment`, `discussion`, `discussion_comment`.

### 5a. Create a Webhook Secret

1. Generate a strong random string (e.g. `openssl rand -hex 32`) → this is your `GITHUB_WEBHOOK_SECRET`.

### 5b. Add the Webhook to a Repository (or Organisation)

1. Go to your GitHub repository → **Settings → Webhooks → Add webhook**.
2. **Payload URL:**
   ```
   https://<your-domain>/api/webhooks/github
   ```
3. **Content type:** `application/json`
4. **Secret:** paste the value you generated above → `GITHUB_WEBHOOK_SECRET`
5. Under **Which events?**, select **Let me select individual events** and tick the events listed above.
6. Ensure **Active** is checked, then click **Add webhook**.

---

## 6. Google (Gmail + Calendar)

**Variables:**

```
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REFRESH_TOKEN=
GOOGLE_PUBSUB_TOPIC=
```

### 6a. Create a Google Cloud Project & OAuth Credentials

1. Go to [https://console.cloud.google.com](https://console.cloud.google.com) and create (or select) a project.
2. Enable the following APIs under **APIs & Services → Library**:
   - **Gmail API**
   - **Google Calendar API**
   - **Cloud Pub/Sub API**
3. Go to **APIs & Services → OAuth consent screen**:
   - Choose **Internal** (for a Google Workspace account) or **External**.
   - Fill in the required fields and add the scopes:
     - `https://www.googleapis.com/auth/gmail.readonly`
     - `https://www.googleapis.com/auth/calendar.readonly`
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Add `http://localhost:3000` (and your production URL) under **Authorised redirect URIs**.
5. Copy **Client ID** → `GOOGLE_CLIENT_ID`
6. Copy **Client Secret** → `GOOGLE_CLIENT_SECRET`

### 6b. Get a Refresh Token

Use the OAuth 2.0 Playground or a one-time local script:

**Option A — OAuth 2.0 Playground**
1. Go to [https://developers.google.com/oauthplayground](https://developers.google.com/oauthplayground).
2. Click the gear icon, check **Use your own OAuth credentials**, and enter your Client ID and Secret.
3. In Step 1, select the Gmail and Calendar scopes listed above and click **Authorise APIs**.
4. In Step 2, click **Exchange authorisation code for tokens**.
5. Copy the **Refresh token** → `GOOGLE_REFRESH_TOKEN`

**Option B — Local script**
Run a quick Node script using `googleapis` to perform the OAuth flow and print the refresh token.

### 6c. Create a Pub/Sub Topic for Gmail Push Notifications

1. In your Google Cloud project, go to **Pub/Sub → Topics → Create topic**.
2. Give it a name (e.g. `gmail-notifications`).
3. Note the full topic name:
   ```
   projects/<your-gcp-project>/topics/gmail-notifications
   ```
   → `GOOGLE_PUBSUB_TOPIC`
4. Grant the Gmail service account publish rights on the topic:
   - In the topic's **Permissions**, add the principal `gmail-api-push@system.gserviceaccount.com` with role **Pub/Sub Publisher**.
5. Create a **Subscription** on the topic that pushes to your webhook endpoint:
   ```
   https://<your-domain>/api/webhooks/gmail
   ```

---

## 7. App / Internal Keys

**Variables:**

```
NEXT_PUBLIC_APP_URL=
RENEW_WEBHOOKS_API_KEY=
```

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_APP_URL` | Your app's public base URL, e.g. `https://your-app.pages.dev`. Use `http://localhost:3000` in development. |
| `RENEW_WEBHOOKS_API_KEY` | A long random string that protects the `/api/sources/renew` endpoint. Generate with `openssl rand -hex 32`. Store this value and use it as the `x-api-key` header when calling that endpoint from a cron job or scheduler. |

---

## Quick Reference

| Variable | Service | Where to find it |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase | Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase | Project Settings → API → anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase | Project Settings → API → service_role key |
| `GEMINI_API_KEY` | Google AI Studio | aistudio.google.com/app/apikey |
| `NOTION_API_KEY` | Notion | notion.so/profile/integrations |
| `NOTION_TASKS_DATABASE_IDS` | Notion | Comma-separated database page URLs |
| `NOTION_PROJECTS_DATABASE_IDS` | Notion | Comma-separated database page URLs |
| `NOTION_PROJECT_DATABASE_MAP` | Notion | Self-defined routing (optional) |
| `SLACK_SIGNING_SECRET` | Slack | App → Basic Information |
| `SLACK_BOT_TOKEN` | Slack | App → OAuth & Permissions → Bot Token |
| `SLACK_USER_TOKEN` | Slack | App → OAuth & Permissions → User Token |
| `GITHUB_WEBHOOK_SECRET` | GitHub | Self-generated, added to repo webhook |
| `GOOGLE_CLIENT_ID` | Google Cloud | APIs & Services → Credentials |
| `GOOGLE_CLIENT_SECRET` | Google Cloud | APIs & Services → Credentials |
| `GOOGLE_REFRESH_TOKEN` | Google OAuth | OAuth 2.0 Playground or local script |
| `GOOGLE_PUBSUB_TOPIC` | Google Cloud Pub/Sub | Pub/Sub → Topics |
| `NEXT_PUBLIC_APP_URL` | Self | Your deployment URL |
| `RENEW_WEBHOOKS_API_KEY` | Self | Self-generated random string |

---

## 8. Deploying to Supabase (Schema)

This section covers pushing the local database schema to a remote Supabase project using the CLI via `npx supabase`.

### 8a. Authenticate the CLI

```bash
npx supabase login
```

This opens a browser to generate a personal access token. After completing the flow, the token is stored locally.

**Alternative — token via environment variable:**

1. Go to [https://supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens) and create a token.
2. Export it before running any CLI commands:
   ```bash
   export SUPABASE_ACCESS_TOKEN=your-token-here
   ```

### 8b. Initialise the CLI Project

Run once from the `my-next-app` directory (creates `supabase/config.toml`):

```bash
cd my-next-app
npx supabase init
```

### 8c. Link to Your Remote Project

The project ref is the subdomain in your Supabase URL (e.g. `ranqocapddhfkzvnhfvy` from `https://ranqocapddhfkzvnhfvy.supabase.co`).

```bash
npx supabase link --project-ref <your-project-ref>
```

You will be prompted for your database password (found in the Supabase dashboard under **Project Settings → Database**).

### 8d. Create the Initial Migration

Turn `schema.sql` into a versioned migration file:

```bash
mkdir -p supabase/migrations
cp src/lib/supabase/schema.sql supabase/migrations/20260311000000_initial_schema.sql
```

> Use timestamps as prefixes (`YYYYMMDDHHmmss`) — Supabase applies them in order. For future schema changes, create a new migration file rather than editing the existing one.

### 8e. Push the Schema to Remote

```bash
npx supabase db push
```

This runs all pending migrations against your linked remote database. Safe to re-run — already-applied migrations are skipped.

### 8f. Wire Up the Database Webhook

In the Supabase dashboard → **Database → Webhooks → Create a new hook**:

| Field | Value |
|---|---|
| Table | `events` |
| Events | `INSERT` |
| Method | `POST` |
| URL | `https://<your-domain>/api/process` |
| Header name | `x-api-key` |
| Header value | `<PROCESS_API_KEY>` |

This webhook fires every time a new event row is inserted, triggering the AI processing pipeline directly.

### 8g. Bootstrap Project Summaries

After the schema is live, seed the `projects` table from your `NOTION_PROJECT_DATABASE_MAP` env var by calling:

```bash
curl -X POST https://<your-domain>/api/projects \
  -H "Content-Type: application/json" \
  -d '{"action":"sync"}'
```

This is safe to re-run at any time — it uses an upsert keyed on project name.
