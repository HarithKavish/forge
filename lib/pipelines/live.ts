/**
 * Live pipeline state for one repository: its recent runs and which runners
 * its jobs use. Cached briefly so a page of forty repositories does not cost
 * eighty GitHub calls on every visit, and invalidated by tag whenever a person
 * acts on the repository from Forge.
 */

import { unstable_cache } from "next/cache";

import { ProviderError } from "@/lib/providers/errors";
import {
  getCiVariables,
  getFleetPipeline,
  listRecentRuns,
  runnerChoice,
  type FleetPipelineState,
  type RunnerChoice,
  type WorkflowRun,
} from "@/lib/providers/github/actions";
import type { ProjectMap } from "@/lib/map/model";
import { connectionsFor, githubConnections } from "./github";

export interface LiveRepoState {
  runs: WorkflowRun[];
  runner: RunnerChoice | "unknown";
  /** The fleet's own pipeline on each branch that has reported one. */
  fleet: FleetPipelineState[];
  /** True when DEPLOY_VIA hands deploys to the fleet and Actions is the backup. */
  deploysOnFleet: boolean;
  /** The login of the connection that read it. */
  via?: string;
  canWrite: boolean;
  checkedAt: string;
  error?: string;
}

const LIVE_SECONDS = 60;

export const repoTag = (workspaceId: string, repo: string) =>
  `pipelines:${workspaceId}:${repo.toLowerCase()}`;

/** At most this many repositories are read at once, to stay clear of GitHub's burst limits. */
const PARALLEL = 8;
let running = 0;
const waiting: (() => void)[] = [];

async function limited<T>(work: () => Promise<T>): Promise<T> {
  if (running >= PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  else running += 1;
  try {
    return await work();
  } finally {
    // Hand the slot straight to the next in line, or give it back.
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
}

const NOTHING = { runs: [], runner: "unknown" as const, fleet: [], deploysOnFleet: false, canWrite: false };

async function readRepo(workspaceId: string, repo: string, branches: string[]): Promise<LiveRepoState> {
  const checkedAt = new Date().toISOString();
  const connections = connectionsFor(await githubConnections(workspaceId), repo);
  if (connections.length === 0) {
    return {
      ...NOTHING,
      checkedAt,
      error: "Connect GitHub under Integrations to see live runs.",
    };
  }

  let lastError = "GitHub could not be read.";
  for (const connection of connections) {
    try {
      const token = await connection.token();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15_000);
      try {
        const [runs, variables, ...fleet] = await Promise.all([
          listRecentRuns(token, repo, 30, controller.signal),
          // Reading variables needs admin-level access; without it, say "unknown".
          getCiVariables(token, repo, controller.signal).catch(() => undefined),
          ...branches.map((b) => getFleetPipeline(token, repo, b, controller.signal).catch(() => null)),
        ]);
        return {
          runs,
          runner: variables === undefined ? "unknown" : runnerChoice(variables.runsOn),
          fleet: fleet.filter((f): f is FleetPipelineState => f !== null),
          deploysOnFleet: variables?.deployVia === "fleet",
          via: connection.login,
          canWrite: connection.canWrite,
          checkedAt,
        };
      } finally {
        clearTimeout(timer);
      }
    } catch (cause) {
      lastError =
        cause instanceof ProviderError ? cause.toPublicMessage() : "GitHub could not be read.";
    }
  }
  return { ...NOTHING, checkedAt, error: lastError };
}

export function liveRepoState(workspaceId: string, map: ProjectMap): Promise<LiveRepoState> {
  const repo = map.key;
  // The branch that ships, then the one work lands on.
  const branches = [
    ...new Set([map.flow?.main ? "main" : (map.defaultBranch ?? "main"), map.defaultBranch ?? "main"]),
  ];
  return unstable_cache(
    () => limited(() => readRepo(workspaceId, repo, branches)),
    ["pipelines-live", workspaceId, repo, ...branches],
    { revalidate: LIVE_SECONDS, tags: [repoTag(workspaceId, repo)] },
  )();
}

/** Something the latest run of any workflow, or the fleet's pipeline, says is broken. */
export function liveFailures(state: LiveRepoState): number {
  const runs = [...latestByWorkflow(state.runs).values()].filter((r) => r.conclusion === "failure").length;
  const bad = (s?: { state: string }) => s?.state === "failure" || s?.state === "error";
  return runs + state.fleet.filter((f) => bad(f.checks) || bad(f.deploy)).length;
}

/** The latest run of each workflow file, newest first. */
export function latestByWorkflow(runs: WorkflowRun[]): Map<string, WorkflowRun> {
  const latest = new Map<string, WorkflowRun>();
  for (const run of runs) {
    if (!latest.has(run.workflowFile)) latest.set(run.workflowFile, run);
  }
  return latest;
}
