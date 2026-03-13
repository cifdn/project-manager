# OpenPM

An automated AI project manager that monitors activity across Slack, Gmail, GitHub, and Google Calendar in real time. Events are processed by Gemini, cross-referenced against your Notion workspace, and surfaced as structured task suggestions for human review. Nothing is written to Notion without explicit approval.

## Table of Contents

1. [How It Works](#how-it-works)
2. [Tech Stack](#tech-stack)
3. [Project Structure](#project-structure)
4. [Prerequisites](#prerequisites)
5. [Local Development](#local-development)
6. [Environment Variables](#environment-variables)
7. [Database Setup](#database-setup)
8. [Deployment](#deployment)
9. [API Routes](#api-routes)
10. [UI Views](#ui-views)

---

## How It Works

1. **Ingest** — Webhook endpoints receive events from Slack, Gmail, GitHub, and Google Calendar, verify their signatures, and persist them to Supabase.
2. **Process** — An async processing pipeline calls Gemini with the raw event plus Notion task/project context and calendar data. The model produces a structured suggestion (title, description, project, urgency, optional due date) deduplicated against existing Notion tasks.
3. **Review** — The user reviews pending suggestions in the UI, optionally editing before approval.
4. **Write** — On approval, the task is created in the correct Notion database. Nothing is written autonomously.

Gmail and Google Calendar webhook channels expire every ~7 days and are renewed automatically via the `/api/sources/renew` endpoint, called by an external cron job.

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript 5 |
| Styling | Tailwind CSS 4 |
| AI | Google Gemini (`@google/generative-ai`) |
| Database | Supabase (Postgres + Realtime) |
| Task store | Notion (`@notionhq/client`) |
| Google APIs | Gmail, Calendar, Cloud Pub/Sub (`googleapis`) |
| Deployment | Cloudflare Workers via OpenNext (`@opennextjs/cloudflare`) |

## Project Structure

```
openpm/                         # Next.js application
├── src/
│   ├── app/
│   │   ├── page.tsx            # Redirects to /pending
│   │   ├── pending/            # Pending approval queue
│   │   ├── feed/               # Live event feed
│   │   ├── approved/           # Approved tasks log
│   │   ├── sources/            # Webhook source health
│   │   └── api/
│   │       ├── webhooks/
│   │       │   ├── slack/      # Slack Event API
│   │       │   ├── github/     # GitHub repository webhooks
│   │       │   ├── gmail/      # Gmail via Cloud Pub/Sub
│   │       │   └── calendar/   # Google Calendar push notifications
│   │       ├── process/        # AI processing pipeline trigger
│   │       ├── projects/       # Notion project list
│   │       ├── suggestions/    # Fetch pending suggestions
│   │       ├── suggest/
│   │       │   ├── approve/    # Approve a suggestion → write to Notion
│   │       │   └── dismiss/    # Dismiss a suggestion
│   │       ├── sources/
│   │       │   ├── health/     # Webhook channel status
│   │       │   └── renew/      # Renew expiring Gmail/Calendar channels
│   │       └── slack/
│   │           ├── channels/   # List Slack channels
│   │           └── join/       # Join a Slack channel
│   ├── components/
│   │   ├── feed/               # LiveFeed, SourcesHealth
│   │   ├── review/             # PendingQueue, ApprovedLog, SuggestionCard
│   │   ├── notion/             # NotionTestView
│   │   └── ui/                 # Nav, badges
│   ├── lib/
│   │   ├── ai/                 # Gemini agent and tool definitions
│   │   ├── gemini/             # Event processing logic
│   │   ├── google/             # Calendar client
│   │   ├── notion/             # Notion client and project queries
│   │   ├── supabase/           # Supabase client and schema
│   │   └── webhooks/           # Signature verification helpers
│   └── types/                  # Shared TypeScript types
├── supabase/
│   └── migrations/             # SQL schema migrations
├── wrangler.jsonc              # Cloudflare Workers config
└── open-next.config.ts         # OpenNext/Cloudflare adapter config
```

## Prerequisites

- Node.js 20+
- A [Supabase](https://supabase.com) project
- A [Cloudflare](https://cloudflare.com) account (for deployment)
- API credentials for every integration you want to enable — see [INTEGRATIONS.md](INTEGRATIONS.md) for step-by-step setup

## Local Development

```bash
cd openpm
npm install
npm run dev
```

The app will be available at [http://localhost:3000](http://localhost:3000) and immediately redirects to `/pending`.

To preview on the Cloudflare runtime locally:

```bash
npm run preview
```

## Environment Variables

Copy `.env.local.example` to `.env.local` and fill in the values. Full instructions for obtaining every credential are in [INTEGRATIONS.md](INTEGRATIONS.md).

```
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# Gemini
GEMINI_API_KEY=

# Notion
NOTION_API_KEY=
NOTION_TASKS_DATABASE_IDS=        # comma-separated if multiple
NOTION_PROJECTS_DATABASE_IDS=
NOTION_PROJECT_DATABASE_MAP=      # optional: "ProjectName:database_id,..."

# Slack
SLACK_SIGNING_SECRET=
SLACK_BOT_TOKEN=
SLACK_USER_TOKEN=                 # optional: needed for user-to-user DMs

# GitHub
GITHUB_WEBHOOK_SECRET=

# Google (Gmail + Calendar)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REFRESH_TOKEN=
GOOGLE_PUBSUB_TOPIC=

# App
NEXT_PUBLIC_APP_URL=              # e.g. https://your-app.pages.dev
RENEW_WEBHOOKS_API_KEY=           # protects /api/sources/renew
```

## Database Setup

Apply migrations using the Supabase CLI:

```bash
# Link to your remote project
npx supabase link --project-ref <your-project-ref>

# Push schema migrations
npx supabase db push
```

Then wire up a Supabase **Database Webhook** on the `events` table (INSERT) pointing directly at `https://<your-domain>/api/process` with an `x-api-key` header set to `PROCESS_API_KEY`.

See [INTEGRATIONS.md § Deploying to Supabase](INTEGRATIONS.md#8-deploying-to-supabase-schema) for the full walkthrough.

## Deployment

Deploy to Cloudflare Workers:

```bash
cd openpm
npm run deploy
```

This runs `opennextjs-cloudflare build && opennextjs-cloudflare deploy`, bundling the Next.js app for the Cloudflare Workers runtime. Worker configuration is in [openpm/wrangler.jsonc](openpm/wrangler.jsonc).

After deploying, configure each integration's webhook URL to point at your production domain (e.g. `https://openpm.<your-subdomain>.workers.dev`).

## API Routes

| Route | Method | Description |
|---|---|---|
| `/api/webhooks/slack` | POST | Receive Slack Event API payloads |
| `/api/webhooks/github` | POST | Receive GitHub repository webhook events |
| `/api/webhooks/gmail` | POST | Receive Gmail push notifications via Cloud Pub/Sub |
| `/api/webhooks/calendar` | POST | Receive Google Calendar push notifications |
| `/api/process` | POST | Trigger async AI processing for a queued event |
| `/api/suggestions` | GET | List pending suggestions |
| `/api/suggest/approve` | POST | Approve a suggestion and write it to Notion |
| `/api/suggest/dismiss` | POST | Dismiss a suggestion |
| `/api/projects` | GET | Fetch Notion project list |
| `/api/sources/health` | GET | Check webhook channel status for all sources |
| `/api/sources/renew` | POST | Renew expiring Gmail/Calendar webhook channels |
| `/api/slack/channels` | GET | List Slack channels the bot can see |
| `/api/slack/join` | POST | Join a Slack channel |

## UI Views

| Route | View | Description |
|---|---|---|
| `/pending` | Pending Approval | Task suggestions awaiting review; filterable by urgency and project |
| `/feed` | Live Feed | Real-time stream of all ingested events |
| `/approved` | Approved Log | History of tasks approved and written to Notion |
| `/sources` | Source Health | Status of all webhook channels with renewal controls |

Per-suggestion actions: **Approve** · **Edit then approve** · **Review Notion draft** · **Review email draft** · **Dismiss**

---

## Out of Scope (v1)

- Autonomous task creation without user approval
- Sending emails or posting Slack messages from the UI
- Multi-user or shared review queues
- Native mobile application
- Integrations beyond the five named sources