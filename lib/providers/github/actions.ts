/**
 * GitHub Actions: read a repository's runs, start a workflow, re-run what
 * failed, and choose which runners its jobs use.
 *
 * Like the adapter beside it, this talks only to GitHub's REST API and knows
 * nothing about projects or the database. It is the one place in Forge that
 * writes to a provider, and every write is something a person asked for from
 * the Pipelines page: start a run, re-run a failed one, switch runners.
 * Nothing here deletes, merges or changes code.
 *
 * Runner choice uses the convention the CI fleet documents: a workflow says
 *   runs-on: ${{ fromJSON(vars.RUNS_ON || '"ubuntu-latest"') }}
 * and the repository variable RUNS_ON picks GitHub's runners (unset) or the
 * fleet (["self-hosted","fleet"]).
 */

import { isRepositoryName } from "@/lib/map/repository-name";
import {
  ProviderAuthError,
  ProviderPermissionError,
  ProviderRateLimitError,
  ProviderUnavailableError,
} from "../errors";

const API = "https://api.github.com";

export const FLEET_RUNS_ON = '["self-hosted","fleet"]';

export interface WorkflowRun {
  id: number;
  name: string;
  /** Workflow file name, e.g. "build.yml". */
  workflowFile: string;
  status: string;
  conclusion: string | null;
  event: string;
  branch: string | null;
  runNumber: number;
  attempt: number;
  createdAt: string;
  updatedAt: string;
  url: string;
}

interface RawRun {
  id: number;
  name: string | null;
  path: string;
  status: string;
  conclusion: string | null;
  event: string;
  head_branch: string | null;
  run_number: number;
  run_attempt?: number;
  created_at: string;
  updated_at: string;
  html_url: string;
}

/**
 * The API path of a repository. Names can come from an imported file, and a
 * crafted one ("a/b/../../orgs/x", "a/b?") would point a token-bearing request
 * at another endpoint, so nothing but a plain owner/name gets through.
 */
function repoPath(repo: string): string {
  if (!isRepositoryName(repo)) {
    throw new ProviderPermissionError("That is not a GitHub repository name.", "github");
  }
  return `/repos/${repo}`;
}

async function call(
  token: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(API + path, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "Forge (forge.harithkavish.com)",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal,
      cache: "no-store",
    });
  } catch (cause) {
    throw new ProviderUnavailableError("Could not reach the GitHub API.", "github", cause);
  }
  if (response.ok || response.status === 404) return response;
  if (response.status === 401) {
    throw new ProviderAuthError("GitHub rejected the stored token. Reconnect GitHub.", "github");
  }
  if (response.status === 403 || response.status === 429) {
    if (response.headers.get("x-ratelimit-remaining") === "0") {
      throw new ProviderRateLimitError("GitHub rate limit reached.", "github");
    }
    throw new ProviderPermissionError(
      "GitHub refused: the connection lacks permission for this repository.",
      "github",
    );
  }
  if (response.status === 422) {
    // Dispatch: the workflow has no workflow_dispatch trigger on that ref.
    throw new ProviderPermissionError(
      "GitHub refused the request: this workflow cannot be started by hand on that branch.",
      "github",
    );
  }
  throw new ProviderUnavailableError(`GitHub answered ${response.status}.`, "github");
}

const fileOf = (path: string) => path.split("/").pop() ?? path;

/** Most recent runs first. A repository with Actions disabled or gone reads as none. */
export async function listRecentRuns(
  token: string,
  repo: string,
  perPage = 30,
  signal?: AbortSignal,
): Promise<WorkflowRun[]> {
  const response = await call(token, "GET", `${repoPath(repo)}/actions/runs?per_page=${perPage}`, undefined, signal);
  if (response.status === 404) return [];
  const data = (await response.json()) as { workflow_runs?: RawRun[] };
  return (data.workflow_runs ?? []).map((r) => ({
    id: r.id,
    name: r.name ?? fileOf(r.path),
    workflowFile: fileOf(r.path),
    status: r.status,
    conclusion: r.conclusion,
    event: r.event,
    branch: r.head_branch,
    runNumber: r.run_number,
    attempt: r.run_attempt ?? 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    url: r.html_url,
  }));
}

export async function dispatchWorkflow(
  token: string,
  repo: string,
  workflowFile: string,
  ref: string,
): Promise<void> {
  const response = await call(
    token,
    "POST",
    `${repoPath(repo)}/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`,
    { ref },
  );
  if (response.status === 404) {
    throw new ProviderPermissionError(`GitHub has no workflow ${workflowFile} in ${repo}.`, "github");
  }
}

export async function rerunFailedJobs(token: string, repo: string, runId: number): Promise<void> {
  const response = await call(token, "POST", `${repoPath(repo)}/actions/runs/${runId}/rerun-failed-jobs`);
  if (response.status === 404) {
    throw new ProviderPermissionError("GitHub no longer has that run.", "github");
  }
}

/** The repository's RUNS_ON variable, or null when it is not set (GitHub's runners). */
export async function getRunsOn(token: string, repo: string, signal?: AbortSignal): Promise<string | null> {
  const response = await call(token, "GET", `${repoPath(repo)}/actions/variables/RUNS_ON`, undefined, signal);
  if (response.status === 404) return null;
  const data = (await response.json()) as { value?: string };
  return data.value ?? null;
}

/** Who owns a repository and who can see it, from GitHub at this moment. Null when it can't be seen. */
export async function getRepositoryFacts(
  token: string,
  repo: string,
): Promise<{ owner: string; private: boolean; fork: boolean } | null> {
  const response = await call(token, "GET", `${repoPath(repo)}`);
  if (response.status === 404) return null;
  const data = (await response.json()) as { owner?: { login?: string }; private?: boolean; fork?: boolean };
  return { owner: data.owner?.login ?? "", private: data.private === true, fork: data.fork !== false };
}

/** The two variables that choose where a repository's CI runs. Other variables are never kept. */
export async function getCiVariables(
  token: string,
  repo: string,
  signal?: AbortSignal,
): Promise<{ runsOn: string | null; deployVia: string | null }> {
  const response = await call(token, "GET", `${repoPath(repo)}/actions/variables?per_page=30`, undefined, signal);
  if (response.status === 404) return { runsOn: null, deployVia: null };
  const data = (await response.json()) as { variables?: { name: string; value: string }[] };
  const value = (name: string) => data.variables?.find((v) => v.name === name)?.value ?? null;
  return { runsOn: value("RUNS_ON"), deployVia: value("DEPLOY_VIA") };
}

export interface FleetPipelineState {
  branch: string;
  sha: string;
  checks?: FleetStep;
  deploy?: FleetStep;
}

export interface FleetStep {
  state: "success" | "failure" | "error" | "pending";
  description: string;
  at: string;
}

/**
 * What the CI fleet's own pipeline said about a branch's latest commit. Those
 * jobs never touch GitHub Actions: they report as commit statuses named
 * fleet/checks, fleet/deploy, and fleet/pipeline when the file is invalid.
 */
export async function getFleetPipeline(
  token: string,
  repo: string,
  branch: string,
  signal?: AbortSignal,
): Promise<FleetPipelineState | null> {
  const response = await call(
    token,
    "GET",
    `${repoPath(repo)}/commits/${encodeURIComponent(branch)}/status?per_page=100`,
    undefined,
    signal,
  );
  if (response.status === 404) return null;
  const data = (await response.json()) as {
    sha: string;
    statuses?: { context: string; state: FleetStep["state"]; description: string | null; updated_at: string }[];
  };
  const step = (...contexts: string[]): FleetStep | undefined => {
    const hit = data.statuses?.find((s) => contexts.includes(s.context));
    return hit ? { state: hit.state, description: hit.description ?? "", at: hit.updated_at } : undefined;
  };
  const checks = step("fleet/pipeline", "fleet/checks");
  const deploy = step("fleet/deploy");
  return checks || deploy ? { branch, sha: data.sha, checks, deploy } : null;
}

/** Set RUNS_ON, or delete it with null so the workflows fall back to GitHub's runners. */
export async function setRunsOn(token: string, repo: string, value: string | null): Promise<void> {
  if (value === null) {
    await call(token, "DELETE", `${repoPath(repo)}/actions/variables/RUNS_ON`);
    return;
  }
  const existing = await getRunsOn(token, repo);
  if (existing === null) {
    await call(token, "POST", `${repoPath(repo)}/actions/variables`, { name: "RUNS_ON", value });
  } else {
    await call(token, "PATCH", `${repoPath(repo)}/actions/variables/RUNS_ON`, { name: "RUNS_ON", value });
  }
}

export type RunnerChoice = "fleet" | "github" | "custom";

export function runnerChoice(runsOn: string | null): RunnerChoice {
  if (runsOn === null || runsOn.trim() === "" || runsOn.includes("ubuntu-latest")) return "github";
  return runsOn.includes("fleet") ? "fleet" : "custom";
}
