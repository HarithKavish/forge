# Forge

One place to see everything your projects are built on.

Modern projects rarely live in one platform — a repo on GitHub, an instance on
AWS, a cluster on Atlas, a zone on Cloudflare. Each provider knows about its own
resources. None of them knows about your *project*. Forge is the layer that
does: it shows which resources belong to which project, which belong to nothing
at all, which look forgotten, what they cost, whether they're healthy, and where
to go to manage them.

Forge reads and organizes. It never deletes, terminates or changes your
infrastructure. The one thing it can start is a pipeline: run a workflow, re-run
a failed one, or choose which runners a repository uses, each by an explicit
click. See [docs/MAP.md](docs/MAP.md).

**Live at <https://forge.harithkavish.com>.**

## Stack

Next.js 15 (App Router) · TypeScript · Postgres (Neon) · Drizzle ORM ·
Auth.js · Tailwind v4 · deployed on Vercel.

## Getting started

Requires Node 20+, a Postgres database ([Neon](https://neon.tech) free tier is
enough), and a Google OAuth client.

```bash
npm install
cp .env.example .env.local
```

Fill in `.env.local`:

| Variable | How to get it |
|---|---|
| `DATABASE_URL` | Neon → your database → pooled connection string |
| `AUTH_SECRET` | `npx auth secret` |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | [docs/AUTH.md](docs/AUTH.md) walks through Google Cloud Console |

`FORGE_ENCRYPTION_KEYS` can stay empty for now — it is only needed once a
provider integration actually stores a credential.

The Google OAuth client needs this exact redirect URI for local development:

```
http://localhost:3000/api/auth/callback/google
```

Then apply the schema and run:

```bash
npm run db:migrate
npm run dev
```

## Layout

```
app/
  login/              Google sign-in
  api/auth/           Auth.js route handler (defines the OAuth callback URL)
  (app)/              authenticated shell — home, projects, pipelines, resources,
                      worldview, integrations, alerts, settings
middleware.ts         route protection; unauthenticated requests never render
components/
  shell/              sidebar, drawer, brand, theme toggle
  ui/                 status badges, cards, tabs, filters, tables
  map/                the projects map: overview, delivery, systems, findings, table
  pipelines/          live runs and the controls that start them
  project/ resource/  domain components
lib/
  auth/               Auth.js config, session, workspace provisioning
  data/               the read API the UI talks to — swap for real queries
  map/                the map's record, import format and vocabulary (pure)
  pipelines/          live GitHub Actions and CI fleet state
  db/                 Drizzle schema, client, migrations
  crypto/             credential envelope encryption
  providers/          ProviderAdapter interface + registry
docs/ARCHITECTURE.md  design decisions and build order
docs/AUTH.md          Google OAuth setup and the identity model
docs/DEPLOYMENT.md    how this goes live
docs/MAP.md           the projects map and pipelines
docs/WORLDVIEW.md     proposed: live agent-session map (design only, not built)
```

## Current phase

**Authentication is real.** Google OAuth via Auth.js, with users, Google account
links and workspaces persisted in Postgres. Google is a sign-in *method*, not
Forge's identity model — the Google id lives only in `accounts`, while
`users.id` is a Forge uuid that everything else hangs off. See
[docs/AUTH.md](docs/AUTH.md).

**Providers are connected** through the adapters in `lib/providers/`; see
[docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run db:generate` | Generate a migration from schema changes |
| `npm run db:migrate` | Apply migrations |
| `npm run db:studio` | Browse the database |
