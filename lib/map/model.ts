/**
 * The projects map: what each project is, how it ships, and whether it still
 * earns its place.
 *
 * A map is imported once (Settings → Workspace) from the file the retired
 * projects page was built from, then maintained here. Each entry becomes an
 * ordinary Forge project whose `metadata.map` holds the record below, so the
 * map lives in the workspace's own database row and nowhere else: none of it
 * is ever committed to this repository.
 *
 * This module is pure: parsing and derivation only, no database, no network.
 */

import { z } from "zod";

import { isRepositoryName } from "./repository-name";

/* -------------------------------------------------------------------------- */
/* Record stored on a project                                                  */
/* -------------------------------------------------------------------------- */

export const VERDICTS = ["keep", "decide", "redundant", "historical"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const MEMBERSHIPS = ["covered", "undecided", "excluded"] as const;
export type MembershipState = (typeof MEMBERSHIPS)[number];

export const STEP_KINDS = ["source", "build", "artifact", "host", "address"] as const;
export type StepKind = (typeof STEP_KINDS)[number];

export interface MapRunInfo {
  triggers: string[];
  branches: string[];
  secrets: string[];
  cron: string[];
  last?: { conclusion: string | null; at: string; branch?: string; event?: string };
}

export interface MapStep {
  kind: StepKind;
  icon: string;
  name: string;
  short?: string;
  detail?: string;
  where?: string;
  url?: string;
  branch?: string;
  /** Workflow file name, for a build step run by GitHub Actions. */
  workflow?: string;
  run?: MapRunInfo;
  /** Whether the address answered when the map was last checked. */
  probe?: { status: number | null; ok: boolean | null };
  /** An API host: nothing is expected at its root, so a 404 there is fine. */
  api?: boolean;
  status?: "warn";
  statusNote?: string;
}

export interface MapPipeline {
  label: string;
  steps: MapStep[];
}

export interface MapWorkflow {
  file: string;
  triggers: string[];
  branches: string[];
  cron: string[];
  secrets: string[];
  lastRun?: { conclusion: string | null; at: string; branch?: string; event?: string };
}

export interface MapFinding {
  level: "attention" | "info";
  title: string;
  body: string;
  /** Every project the finding names, by map key, so the view can list them together. */
  keys: string[];
}

export interface MapSystem {
  id: string;
  label: string;
  type: string;
  blurb: string;
  members: { to: string; label: string }[];
}

export interface MapCloudItem {
  provider: string;
  account?: string;
  kind?: string;
  name: string;
  note?: string;
}

export interface ProjectMap {
  version: 1;
  kind: "repository" | "local";
  /** "owner/name" for a repository, "local:<name>" for a project with none. */
  key: string;
  name: string;
  owner?: string;
  ownerType?: "User" | "Organization";
  description?: string;
  summary?: string;
  action?: string;
  notes: string[];
  cluster: { id: string; label: string; blurb?: string; order: number };
  verdict: Verdict;
  membership: {
    state: MembershipState;
    role?: string | null;
    adoption?: string | null;
    reason?: string | null;
    lastChecked?: string | null;
    source?: string | null;
  };
  recommend?: string | null;
  visibility?: "public" | "private";
  archived?: boolean;
  fork?: boolean;
  github?: string;
  homepage?: string | null;
  defaultBranch?: string;
  language?: string | null;
  languages: string[];
  created?: string;
  pushed?: string;
  lastReal?: string | null;
  lastRealMessage?: string | null;
  activity?: string;
  commits?: number;
  branchCount?: number;
  releases?: number;
  latestRelease?: string | null;
  flow?: Record<string, boolean>;
  /** Where it ends up, as platform keys (pages, workers, vercel...). */
  platforms: string[];
  delivery: MapPipeline[];
  workflows: MapWorkflow[];
  uses: { icon: string; name: string; detail?: string }[];
  urls: { label: string; url: string; status?: number | null }[];
  relations: { to: string; type: string; label: string }[];
  redundancy: { kind: string; with: string[]; why?: string };
  findings: MapFinding[];
  /** Present on the hub of a system (the design system, identity...). */
  system?: MapSystem;
  cloud: MapCloudItem[];
  local?: { path: string; modified?: string; size?: string; risk?: string };
  importedAt: string;
  /** When the facts in this record were collected, before import. */
  asOf: string;
  /** Set when classification was last changed in Forge rather than imported. */
  editedAt?: string;
}

export function isProjectMap(value: unknown): value is ProjectMap {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<ProjectMap>;
  return (
    v.version === 1 &&
    typeof v.key === "string" &&
    (v.kind === "local" || (v.kind === "repository" && isRepositoryName(v.key))) &&
    typeof v.name === "string" &&
    Array.isArray(v.delivery) &&
    typeof v.verdict === "string"
  );
}

/* -------------------------------------------------------------------------- */
/* Derived facts                                                               */
/* -------------------------------------------------------------------------- */

export function stepFails(step: MapStep): boolean {
  return (
    (step.probe !== undefined && step.probe.ok === false) ||
    step.run?.last?.conclusion === "failure"
  );
}

export function stepWarns(step: MapStep): boolean {
  return step.status === "warn" || step.run?.last?.conclusion === "failure";
}

/** A failing deploy run or an address not answering: the map's "delivery problem". */
export function hasDeliveryProblem(map: ProjectMap): boolean {
  return map.delivery.some((p) => p.steps.some(stepFails));
}

export function isDeployed(map: ProjectMap): boolean {
  return !map.platforms.every((p) => p === "none");
}

/** Health for the project row: Forge's own scale, from what the map knows. */
export function mapHealth(map: ProjectMap): "healthy" | "warning" | "error" | "unknown" {
  if (hasDeliveryProblem(map)) return "error";
  if (map.delivery.some((p) => p.steps.some((s) => s.status === "warn"))) return "warning";
  if (!isDeployed(map)) return "unknown";
  return "healthy";
}

export function daysSince(iso: string | null | undefined, now = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((now - t) / 86_400_000));
}

/** Words a search box matches against: everything a person might remember. */
export function mapHaystack(map: ProjectMap): string {
  const steps = map.delivery.flatMap((p) => [
    p.label,
    ...p.steps.flatMap((s) => [s.name, s.detail, s.short, s.workflow, ...(s.run?.secrets ?? [])]),
  ]);
  return [
    map.key,
    map.summary,
    map.description,
    map.action,
    map.cluster.label,
    ...map.notes,
    map.redundancy.why,
    map.recommend,
    map.language,
    ...map.platforms,
    ...steps,
    ...map.uses.map((u) => u.name),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/** Every workflow a person could start or watch, with the step that names it. */
export function mapWorkflows(map: ProjectMap): {
  file: string;
  pipeline: string;
  step?: MapStep;
  workflow?: MapWorkflow;
}[] {
  const seen = new Map<string, { file: string; pipeline: string; step?: MapStep; workflow?: MapWorkflow }>();
  for (const pipeline of map.delivery) {
    for (const step of pipeline.steps) {
      if (step.workflow && !seen.has(step.workflow)) {
        seen.set(step.workflow, { file: step.workflow, pipeline: pipeline.label, step });
      }
    }
  }
  for (const workflow of map.workflows) {
    const existing = seen.get(workflow.file);
    if (existing) existing.workflow = workflow;
    else seen.set(workflow.file, { file: workflow.file, pipeline: "Other workflows", workflow });
  }
  return [...seen.values()];
}

export function canDispatch(entry: { step?: MapStep; workflow?: MapWorkflow }): boolean {
  const triggers = entry.workflow?.triggers ?? entry.step?.run?.triggers ?? [];
  return triggers.includes("workflow_dispatch");
}

/* -------------------------------------------------------------------------- */
/* Import                                                                      */
/* -------------------------------------------------------------------------- */

const str = z.string().max(4000);
const optStr = str.nullish().transform((v) => v ?? undefined);
/** Links are rendered as links, so only web addresses are accepted. */
const webUrl = str.regex(/^https?:\/\//i, "must be a web address");
const optWebUrl = z
  .union([webUrl, z.literal("")])
  .nullish()
  .transform((v) => v || undefined);
const strList = z.array(str).max(200).default([]);

const runSchema = z.object({
  triggers: strList,
  branches: strList,
  secrets: strList,
  cron: strList,
  last: z
    .object({
      conclusion: str.nullable(),
      at: str,
      branch: optStr,
      event: optStr,
    })
    .nullish()
    .transform((v) => v ?? undefined),
});

const stepSchema = z.object({
  kind: z.enum(STEP_KINDS),
  icon: str,
  name: str,
  short: optStr,
  detail: optStr,
  where: optStr,
  url: optWebUrl,
  branch: optStr,
  workflow: optStr,
  run: runSchema.nullish().transform((v) => v ?? undefined),
  probe: z
    .object({ status: z.number().nullable().default(null), ok: z.boolean().nullable() })
    .nullish()
    .transform((v) => v ?? undefined),
  api: z.boolean().optional(),
  status: z.literal("warn").nullish().transform((v) => v ?? undefined),
  statusNote: optStr,
});

const pipelineSchema = z.object({ label: str, steps: z.array(stepSchema).max(40) });

const lastRunSchema = runSchema.shape.last;

const repoSchema = z.object({
  id: str.refine(isRepositoryName, "must be owner/name"),
  owner: str,
  name: str,
  description: optStr,
  homepage: optWebUrl,
  visibility: z.enum(["public", "private"]).optional(),
  archived: z.boolean().optional(),
  fork: z.boolean().optional(),
  created: optStr,
  pushed: optStr,
  lastReal: optStr,
  lastRealMessage: optStr,
  activity: optStr,
  commits: z.number().nullish().transform((v) => v ?? undefined),
  branchCount: z.number().nullish().transform((v) => v ?? undefined),
  releases: z.number().nullish().transform((v) => v ?? undefined),
  latestRelease: optStr,
  defaultBranch: optStr,
  language: optStr,
  languages: strList,
  flow: z.record(z.boolean()).nullish().transform((v) => v ?? undefined),
  workflows: z
    .array(
      z.object({
        file: str,
        triggers: strList,
        branches: strList,
        cron: strList,
        secrets: strList,
        lastRun: lastRunSchema,
      }),
    )
    .max(100)
    .default([]),
  cluster: str,
  verdict: z.enum(VERDICTS),
  summary: optStr,
  action: optStr,
  notes: strList,
  urls: z
    .array(z.object({ label: str, url: webUrl, status: z.number().nullish() }))
    .max(50)
    .default([]),
  relations: z.array(z.object({ to: str, type: str })).max(100).default([]),
  redundancy: z
    .object({ kind: str, with: strList, why: optStr })
    .default({ kind: "none", with: [] }),
  membership: z.object({
    state: z.enum(MEMBERSHIPS),
    role: str.nullish(),
    adoption: str.nullish(),
    reason: str.nullish(),
    lastChecked: str.nullish(),
    source: str.nullish(),
  }),
  recommend: str.nullish(),
  delivery: z.array(pipelineSchema).max(20).default([]),
  platforms: strList,
  uses: z
    .array(z.object({ icon: str, name: str, detail: optStr }))
    .max(50)
    .default([]),
  github: optWebUrl,
});

export const mapFileSchema = z.object({
  asOf: str,
  accounts: z
    .array(z.object({ login: str, type: str.optional() }).passthrough())
    .max(50)
    .default([]),
  vocab: z.object({
    clusters: z.record(z.object({ label: str, blurb: optStr })),
    relation_types: z.record(str).default({}),
  }),
  repos: z.array(repoSchema).max(2000),
  systems: z
    .array(
      z.object({
        id: str,
        label: str,
        hub: str,
        type: str.default(""),
        blurb: str.default(""),
        members: z.array(z.object({ to: str, label: str })).max(500).default([]),
      }),
    )
    .max(100)
    .default([]),
  local: z
    .array(
      z.object({
        name: str,
        path: str,
        modified: optStr,
        size: optStr,
        summary: optStr,
        risk: optStr,
      }),
    )
    .max(200)
    .default([]),
  cloud: z
    .object({
      cloudflare: z
        .array(
          z.object({
            account: str,
            kind: str,
            items: z.array(z.object({ name: str, repo: optStr, note: optStr })).max(500),
          }),
        )
        .default([]),
      elsewhere: z
        .array(
          z.object({
            provider: str,
            items: z.array(z.object({ name: str, repo: optStr })).max(500),
          }),
        )
        .default([]),
    })
    .default({ cloudflare: [], elsewhere: [] }),
  findings: z
    .array(
      z.object({
        level: z.enum(["attention", "info"]),
        title: str,
        body: str,
        repos: z.union([z.array(str), str]).default([]),
        local: strList,
      }),
    )
    .max(500)
    .default([]),
});

export type MapFile = z.infer<typeof mapFileSchema>;

/**
 * Turns the exported file into one record per project. Everything the old page
 * held at the top level (systems, cloud resources, findings) is attached to the
 * projects it names, so no workspace-wide document is needed.
 */
export function projectMapsFromFile(file: MapFile, importedAt: string): ProjectMap[] {
  const clusterIds = Object.keys(file.vocab.clusters);
  const clusterOf = (id: string) => {
    const known = file.vocab.clusters[id];
    return {
      id,
      label: known?.label ?? id,
      blurb: known?.blurb,
      order: known ? clusterIds.indexOf(id) : clusterIds.length,
    };
  };
  const accountType = new Map(file.accounts.map((a) => [a.login, a.type]));
  const relationLabel = (type: string) => file.vocab.relation_types[type] ?? type;

  const findingsFor = new Map<string, MapFinding[]>();
  for (const finding of file.findings) {
    const repoKeys =
      typeof finding.repos === "string"
        ? finding.repos === "@undecided"
          ? file.repos.filter((r) => r.membership.state === "undecided").map((r) => r.id)
          : []
        : finding.repos;
    const keys = [...repoKeys, ...finding.local.map((name) => `local:${name}`)];
    const record: MapFinding = {
      level: finding.level,
      title: finding.title,
      body: finding.body,
      keys,
    };
    for (const key of keys) {
      const list = findingsFor.get(key) ?? [];
      list.push(record);
      findingsFor.set(key, list);
    }
  }

  const cloudFor = new Map<string, MapCloudItem[]>();
  const addCloud = (repo: string | undefined, item: MapCloudItem) => {
    if (!repo) return;
    const list = cloudFor.get(repo) ?? [];
    list.push(item);
    cloudFor.set(repo, list);
  };
  for (const group of file.cloud.cloudflare) {
    for (const item of group.items) {
      addCloud(item.repo, {
        provider: "Cloudflare",
        account: group.account,
        kind: group.kind,
        name: item.name,
        note: item.note,
      });
    }
  }
  for (const group of file.cloud.elsewhere) {
    for (const item of group.items) {
      addCloud(item.repo, { provider: group.provider, name: item.name });
    }
  }

  const systemFor = new Map(file.systems.map((s) => [s.hub, s]));

  const repos: ProjectMap[] = file.repos.map((r) => {
    const type = accountType.get(r.owner);
    const system = systemFor.get(r.id);
    return {
      version: 1,
      kind: "repository",
      key: r.id,
      name: r.name,
      owner: r.owner,
      ownerType: type === "Organization" ? "Organization" : "User",
      description: r.description,
      summary: r.summary,
      action: r.action,
      notes: r.notes,
      cluster: clusterOf(r.cluster),
      verdict: r.verdict,
      membership: r.membership,
      recommend: r.recommend ?? null,
      visibility: r.visibility,
      archived: r.archived,
      fork: r.fork,
      github: r.github ?? `https://github.com/${r.id}`,
      homepage: r.homepage ?? null,
      defaultBranch: r.defaultBranch,
      language: r.language ?? null,
      languages: r.languages,
      created: r.created,
      pushed: r.pushed,
      lastReal: r.lastReal ?? null,
      lastRealMessage: r.lastRealMessage ?? null,
      activity: r.activity,
      commits: r.commits,
      branchCount: r.branchCount,
      releases: r.releases,
      latestRelease: r.latestRelease ?? null,
      flow: r.flow,
      platforms: r.platforms,
      delivery: r.delivery,
      workflows: r.workflows,
      uses: r.uses,
      urls: r.urls.map((u) => ({ label: u.label, url: u.url, status: u.status ?? null })),
      relations: r.relations.map((x) => ({ ...x, label: relationLabel(x.type) })),
      redundancy: r.redundancy,
      findings: findingsFor.get(r.id) ?? [],
      system: system
        ? {
            id: system.id,
            label: system.label,
            type: system.type,
            blurb: system.blurb,
            members: system.members,
          }
        : undefined,
      cloud: cloudFor.get(r.id) ?? [],
      importedAt,
      asOf: file.asOf,
    };
  });

  const locals: ProjectMap[] = file.local.map((l) => ({
    version: 1,
    kind: "local",
    key: `local:${l.name}`,
    name: l.name,
    summary: l.summary,
    action: l.risk,
    notes: [],
    cluster: { id: "local", label: "Only on your PC", blurb: "Projects with no repository.", order: clusterIds.length + 1 },
    verdict: "decide",
    membership: { state: "undecided" },
    languages: [],
    platforms: ["pc"],
    delivery: [],
    workflows: [],
    uses: [],
    urls: [],
    relations: [],
    redundancy: { kind: "none", with: [] },
    findings: findingsFor.get(`local:${l.name}`) ?? [],
    cloud: [],
    local: { path: l.path, modified: l.modified, size: l.size, risk: l.risk },
    importedAt,
    asOf: file.asOf,
  }));

  return [...repos, ...locals];
}

/** A record for a repository Forge discovered on GitHub but the map has not classified yet. */
export function newRepositoryMap(input: {
  fullName: string;
  description?: string;
  private?: boolean;
  defaultBranch?: string;
  ownerType?: string;
  managementUrl?: string;
  now: string;
}): ProjectMap {
  const [owner, name] = input.fullName.split("/");
  return {
    version: 1,
    kind: "repository",
    key: input.fullName,
    name: name ?? input.fullName,
    owner,
    ownerType: input.ownerType === "Organization" ? "Organization" : "User",
    description: input.description,
    summary: input.description,
    action: "Classify it: what it is part of, and whether it earns its place.",
    notes: [],
    cluster: { id: "unsorted", label: "Not sorted yet", order: 999 },
    verdict: "decide",
    membership: { state: "undecided" },
    visibility: input.private ? "private" : "public",
    github: input.managementUrl ?? `https://github.com/${input.fullName}`,
    defaultBranch: input.defaultBranch,
    languages: [],
    platforms: ["none"],
    delivery: [],
    workflows: [],
    uses: [],
    urls: [],
    relations: [],
    redundancy: { kind: "none", with: [] },
    findings: [],
    cloud: [],
    importedAt: input.now,
    asOf: input.now.slice(0, 10),
  };
}
