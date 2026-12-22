# Deploying Forge

Target: **https://forge.harithkavish.com**

## What this build needs

The variables in [.env.example](../.env.example), set on the Vercel project.
`next build` needs `DATABASE_URL` to be present, though any well-formed URL does.

Optional, for the Pipelines page (neither is a secret; without them Forge shows
no fleet and offers no runner switch):

```
CI_FLEET_URL   = https://ci-fleet.<account>.workers.dev
CI_FLEET_OWNER = <the GitHub account the fleet serves>
```

## First deploy

Vercel auto-detects Next.js; there is no `vercel.json` to maintain.

```bash
npx vercel login          # interactive, needs a browser
npx vercel link           # pick or create the "forge" project
npx vercel --prod
```

## Status

Deployed and live on Vercel:

- Project: `harith-kavishs-projects/forge`
- Production: `https://forge-egwzqm24s-harith-kavishs-projects.vercel.app`
- `forge.harithkavish.com` is attached to the project but **not yet resolving
  to it** — see below.

The `*.vercel.app` URL sits behind Vercel Authentication, which is the default
for new projects. That is fine and does not need changing: the setting is

```
ssoProtection: { deploymentType: "all_except_custom_domains" }
```

so the custom domain is exempt and will serve publicly to anyone. Use `npx vercel curl <url>` to fetch the protected `*.vercel.app` URL
from a terminal.

## DNS

`forge.harithkavish.com` is an `A` record to Vercel (`76.76.21.21`), DNS only, in
the Cloudflare zone.

## Subsequent deploys

If the GitHub repository is linked to the Vercel project, pushing to `main`
deploys automatically. Otherwise `npx vercel --prod` from the repo root.

## Verify after deploying

The redirect behaviour is the part most worth checking, because it is enforced
in middleware rather than in the pages:

| Check | Expected |
|---|---|
| `https://forge.harithkavish.com/` signed out | 307 → `/login` |
| `/home` signed out | 307 → `/login` |
| `/projects` signed out | 307 → `/login?next=%2Fprojects` |
| Sign in with any email + a 6-character password | 303 → `/home` |
| Refresh `/home` | stays on `/home` |
| `/login` while signed in | 307 → `/home` |
| Sign out | → `/login`, account offered under "Continue as" |
| `/projects/does-not-exist` | 404 page with routes out |

A quick scripted pass:

```bash
for p in / /home /projects /resources /integrations /alerts /settings; do
  printf '%-16s %s\n' "$p" \
    "$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "https://forge.harithkavish.com$p")"
done
```

Every one should be `307` to `/login` while signed out.

## Notes

- `robots` is set to `noindex` in `app/layout.tsx`. Forge is an application, not
  a site to be crawled — remove that when there is a public surface worth
  indexing.
- Demo state (project assignments, created projects, simulated connections)
  lives in cookies on the visitor's own device. Nothing is shared between
  visitors and nothing is stored server-side.
- Sessions in this build are unsigned cookies. That is safe only because there
  are no real credentials or customer data behind them; see
  `docs/ARCHITECTURE.md` before putting anything real behind this login.
