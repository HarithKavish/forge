# The projects map and pipelines

Forge holds a record of every project a person owns, with or without a
repository: what it is, how it ships, whether it still earns its place, and what
its pipelines are doing now.

## Where the data lives

A map entry is an ordinary project whose `metadata.map` holds a `ProjectMap`
(`lib/map/model.ts`). There is no separate table and no migration. The map is
private to its workspace: **never commit a map file, or names from one, to this
public repository.**

## Importing

Settings → Workspace → Projects map takes a `data.json`. `mapFileSchema`
validates it, and `projectMapsFromFile` turns it into one record per project.

- Entries match by key: `owner/name`, or `local:<name>` for a project with no
  repository. A display name never matches.
- Importing again refreshes collected facts. Classification edited in Forge
  (verdict, group, ecosystem membership, summary, next step) is always kept.
- Nothing is deleted when an entry is missing from a later file.
- Discovered GitHub repositories are filed under the project with the same key,
  unless someone already assigned them.

A repository discovered on GitHub that no entry covers is listed under Projects
with **Add to map**.

## Two kinds of fact

- **Mapped**: delivery chains, address checks and findings, dated by "facts as of".
- **Live**: runs, fleet status and runner choice, read from GitHub and cached for
  60 seconds (`lib/pipelines/live.ts`).

## Pipelines

Two systems run CI, and Forge shows both:

- **GitHub Actions**, on GitHub's runners or the CI fleet's. The repository
  variable `RUNS_ON` chooses, in workflows that read it.
- **Fleet pipelines**, defined by `.fleet/pipeline.json`, which don't use Actions.
  They report as the commit statuses `fleet/checks` and `fleet/deploy`.
  `DEPLOY_VIA=fleet` marks repositories whose Actions deploy is only the backup.

What a person can do (`lib/data/pipeline-actions.ts`): start a workflow that
allows it on one of the repository's flow branches, re-run a failed run's failed
jobs, and switch `RUNS_ON`. Each action checks that the repository belongs to a
project in the caller's workspace before any token is used. The fleet switch is
offered only for its owner's private repositories, because fork code must never
run there. The map only decides whether the button shows; pressing it asks GitHub
for the repository's current owner, visibility and fork status first.

These use the `repo` scope of the connected GitHub account.
